import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import { cookies } from "next/headers";
import { cache } from "react";

import { isDemoStaffAuthEnabled, isSupabaseConfigured } from "@/config/env.schema";
import { getServerEnv } from "@/config/env.server";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { asService, asUser, isDatabaseConfigured, withActor } from "@/server/db/client";

import { PERMISSIONS, type Permission } from "./permissions";
import { createSessionToken, SESSION_TTL_SECONDS, verifySessionToken } from "./session-token";

/**
 * Adaptateur d'authentification de l'équipe (D-028, D-035).
 *
 * L'IDENTITÉ vient soit de Supabase Auth (JWT vérifié par `getClaims`), soit — uniquement
 * hors production, en démonstration et sans Supabase — d'une session signée ouverte avec le
 * mot de passe de démonstration sur un compte FICTIF (`@demo.cis-tech.invalid`).
 * Le RÔLE et les PERMISSIONS sont toujours relus en base, sous l'identité de l'agent
 * (`public.staff_context`, RLS) : un agent désactivé perd l'accès à la requête suivante.
 */

export const STAFF_SESSION_COOKIE = "cis_staff_session";

export interface StaffSession {
  userId: string;
  roleCode: string;
  roleLabel: string;
  displayName: string;
  permissions: ReadonlySet<Permission>;
  /** Origine de l'identité : utile pour l'affichage (« compte de démonstration »). */
  source: "demo" | "supabase";
}

export function can(session: StaffSession, permission: Permission): boolean {
  return session.permissions.has(permission);
}

const KNOWN = new Set<string>(PERMISSIONS);
const isPermission = (value: string): value is Permission => KNOWN.has(value);

type ContextRow = {
  user_id: string;
  role_code: string;
  role_label: string;
  display_name: string | null;
  permissions: string[];
};

async function loadContext(
  userId: string,
  source: StaffSession["source"],
): Promise<StaffSession | null> {
  const rows = await withActor(
    asUser(userId),
    (tx) =>
      tx<
        ContextRow[]
      >`select user_id, role_code, role_label, display_name, permissions from public.staff_context()`,
  );
  const row = rows[0];
  if (!row) return null;
  return {
    userId: row.user_id,
    roleCode: row.role_code,
    roleLabel: row.role_label,
    displayName: row.display_name?.trim() || row.role_label,
    permissions: new Set(row.permissions.filter(isPermission)),
    source,
  };
}

/**
 * Identité Supabase de la requête et niveau d'assurance : `aal2` seulement après le code de
 * l'application d'authentification (double authentification obligatoire pour l'équipe, SE-02).
 */
export async function readSupabaseIdentity(): Promise<{ userId: string; aal2: boolean } | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const sub = data?.claims.sub;
  if (error || !sub) return null;
  return { userId: sub, aal2: data.claims.aal === "aal2" };
}

async function identify(): Promise<{ userId: string; source: StaffSession["source"] } | null> {
  const env = getServerEnv();
  if (isSupabaseConfigured(env)) {
    // Sans double authentification validée, aucune page ni action de la console.
    const identity = await readSupabaseIdentity();
    return identity?.aal2 ? { userId: identity.userId, source: "supabase" } : null;
  }
  if (!isDemoStaffAuthEnabled(env) || !env.SESSION_SECRET) return null;
  const token = (await cookies()).get(STAFF_SESSION_COOKIE)?.value;
  if (!token) return null;
  const userId = verifySessionToken(env.SESSION_SECRET, token, Math.floor(Date.now() / 1000));
  return userId ? { userId, source: "demo" } : null;
}

/** Session de l'agent pour la requête en cours (mémorisée par requête), ou `null`. */
export const getStaffSession = cache(async (): Promise<StaffSession | null> => {
  if (!isDatabaseConfigured()) return null;
  const identity = await identify();
  if (!identity) return null;
  try {
    return await loadContext(identity.userId, identity.source);
  } catch (error) {
    logger.error("staff.context_failed", { error });
    return null;
  }
});

/** Indique si un moyen de connexion de l'équipe existe dans cet environnement. */
export function staffLoginAvailability(): "demo" | "supabase" | "unavailable" {
  const env = getServerEnv();
  if (!isDatabaseConfigured()) return "unavailable";
  if (isSupabaseConfigured(env)) return "supabase";
  return isDemoStaffAuthEnabled(env) ? "demo" : "unavailable";
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** Comparaison à temps constant, indépendante des longueurs. */
export function passwordMatches(candidate: string, expected: string): boolean {
  return timingSafeEqual(digest(candidate), digest(expected));
}

/**
 * Ouvre une session de démonstration. Renvoie `false` pour TOUT échec (compte inconnu,
 * inactif, hors domaine fictif, mot de passe faux) : la réponse ne révèle rien.
 */
export async function openDemoStaffSession(email: string, password: string): Promise<boolean> {
  const env = getServerEnv();
  if (!isDemoStaffAuthEnabled(env) || !env.DEMO_STAFF_PASSWORD || !env.SESSION_SECRET) {
    throw new AppError("DEMO_RESTRICTED", "Connexion de démonstration indisponible.");
  }
  const rows = await withActor(
    asService,
    (tx) => tx<{ id: string | null }[]>`select private.demo_staff_lookup(${email}) as id`,
  );
  const userId = rows[0]?.id ?? null;
  // Comparaison effectuée même si le compte est inconnu (pas d'écart de temps exploitable).
  const ok = passwordMatches(password, env.DEMO_STAFF_PASSWORD) && userId !== null;
  if (!ok || !userId) return false;

  const now = Math.floor(Date.now() / 1000);
  (await cookies()).set(STAFF_SESSION_COOKIE, createSessionToken(env.SESSION_SECRET, userId, now), {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NEXT_PUBLIC_APP_URL.startsWith("https:"),
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return true;
}

export type SupabaseLoginOutcome = "invalid" | "enroll" | "verify" | "done";

/**
 * Connexion de l'équipe par Supabase Auth. Renvoie `invalid` pour TOUT échec (adresse ou mot de
 * passe faux, compte sans rôle d'équipe actif) : la réponse ne révèle rien. Un compte qui n'est
 * pas membre actif de l'équipe est déconnecté aussitôt.
 */
export async function openSupabaseStaffSession(
  email: string,
  password: string,
): Promise<SupabaseLoginOutcome> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  const userId = data.user?.id;
  if (error || !userId) return "invalid";
  const context = await loadContext(userId, "supabase").catch(() => null);
  if (!context) {
    await supabase.auth.signOut();
    return "invalid";
  }
  const { data: level } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (level?.currentLevel === "aal2") return "done";
  return level?.nextLevel === "aal2" ? "verify" : "enroll";
}

export async function closeStaffSession(): Promise<void> {
  const env = getServerEnv();
  if (isSupabaseConfigured(env)) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  (await cookies()).delete(STAFF_SESSION_COOKIE);
}
