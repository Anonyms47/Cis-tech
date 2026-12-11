"use server";

import type { Route } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";

import { AppError, toPublicError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { readSupabaseIdentity, staffLoginAvailability } from "@/server/auth/staff";
import { enforceRateLimit } from "@/server/security/rate-limit";

import { toSvgDataUri } from "./qr-code";
import { safeAdminPath } from "./redirect";

/**
 * Double authentification de l'équipe (SE-02, D-058) par application d'authentification
 * (TOTP, Supabase Auth MFA). Obligatoire : sans niveau `aal2`, la console reste fermée.
 * Chaque action exige une session déjà ouverte par mot de passe (aal1).
 */

export type EnrollResult =
  { ok: true; factorId: string; qrCode: string; secret: string } | { ok: false; message: string };

export type VerifyState = { status: "idle" } | { status: "error"; message: string };

async function requirePasswordSession() {
  if (staffLoginAvailability() !== "supabase") throw new AppError("FORBIDDEN");
  const identity = await readSupabaseIdentity();
  if (!identity) throw new AppError("UNAUTHENTICATED");
  return createSupabaseServerClient();
}

/** Démarre l'inscription d'une application d'authentification (QR code et clé de secours). */
export async function enrollTotpAction(): Promise<EnrollResult> {
  try {
    if (!(await enforceRateLimit("staffMfa")).allowed) throw new AppError("RATE_LIMITED");
    const supabase = await requirePasswordSession();
    // Une inscription abandonnée laisse un facteur non vérifié : on le retire avant d'en créer un.
    const { data: factors } = await supabase.auth.mfa.listFactors();
    for (const factor of factors?.all ?? []) {
      if (factor.factor_type === "totp" && factor.status !== "verified") {
        await supabase.auth.mfa.unenroll({ factorId: factor.id });
      }
    }
    if ((factors?.totp ?? []).length > 0) {
      return { ok: false, message: "Une application est déjà configurée : saisissez son code." };
    }
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "Console CIS-TECH",
    });
    if (error || !data) throw new AppError("INTERNAL", "Inscription impossible.");
    logger.info("staff.mfa_enroll_started");
    const qrCode = toSvgDataUri(data.totp.qr_code);
    if (!qrCode) {
      logger.error("staff.mfa_qr_unexpected_format");
      await supabase.auth.mfa.unenroll({ factorId: data.id });
      throw new AppError("INTERNAL", "Inscription impossible.");
    }
    return { ok: true, factorId: data.id, qrCode, secret: data.totp.secret };
  } catch (error) {
    return { ok: false, message: toPublicError(error).message };
  }
}

const verifySchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Saisissez les 6 chiffres affichés par l'application."),
  factorId: z.uuid().optional(),
});

/** Vérifie le code à 6 chiffres puis ouvre la console (niveau aal2). */
export async function verifyTotpAction(_prev: VerifyState, form: FormData): Promise<VerifyState> {
  const next = safeAdminPath(form.get("suite"));
  try {
    if (!(await enforceRateLimit("staffMfa")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = verifySchema.safeParse({
      code: form.get("code") ?? "",
      factorId: form.get("factorId") || undefined,
    });
    if (!parsed.success) {
      return {
        status: "error",
        message: parsed.error.issues[0]?.message ?? "Code invalide.",
      };
    }
    const supabase = await requirePasswordSession();
    let factorId = parsed.data.factorId;
    if (!factorId) {
      const { data } = await supabase.auth.mfa.listFactors();
      factorId = data?.totp[0]?.id;
    }
    if (!factorId) return { status: "error", message: "Aucune application configurée." };
    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code: parsed.data.code,
    });
    if (error) {
      logger.warn("staff.mfa_failed");
      return { status: "error", message: "Code incorrect ou expiré. Réessayez." };
    }
    logger.info("staff.login_succeeded", { mfa: true });
  } catch (error) {
    const publicError = toPublicError(error);
    if (publicError.code === "RATE_LIMITED") {
      return { status: "error", message: "Trop de tentatives. Réessayez dans 15 minutes." };
    }
    return { status: "error", message: publicError.message };
  }
  redirect(next as Route);
}
