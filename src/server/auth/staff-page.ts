import "server-only";

import type { Route } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { safeAdminPath } from "@/features/staff/redirect";

import type { Permission } from "./permissions";
import { getStaffSession, type StaffSession } from "./staff";

/**
 * Garde des PAGES de la console : sans session → page de connexion (retour au chemin
 * demandé) ; sans la permission → `null`, la page affiche alors un refus explicite.
 * Les données restent de toute façon filtrées par la base (RLS).
 */
export async function requireStaffSession(): Promise<StaffSession> {
  const session = await getStaffSession();
  if (session) return session;
  const path = safeAdminPath((await headers()).get("x-cis-path"));
  const target =
    path === "/admin" ? "/admin/connexion" : `/admin/connexion?suite=${encodeURIComponent(path)}`;
  redirect(target as Route);
}

export async function staffPageAccess(
  permission: Permission,
): Promise<{ session: StaffSession; allowed: boolean }> {
  const session = await requireStaffSession();
  return { session, allowed: session.permissions.has(permission) };
}
