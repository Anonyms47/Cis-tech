"use server";

import type { Route } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";

import { AppError, toPublicError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import {
  closeStaffSession,
  openDemoStaffSession,
  openSupabaseStaffSession,
  staffLoginAvailability,
} from "@/server/auth/staff";
import { enforceRateLimit } from "@/server/security/rate-limit";

import { safeAdminPath } from "./redirect";

export type LoginState = { status: "idle" } | { status: "error"; message: string; email: string };

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(200),
});

const INVALID = "Adresse ou mot de passe incorrect.";

/** Connexion de l'équipe (adaptateur de démonstration ; Supabase Auth en production). */
export async function staffLoginAction(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").slice(0, 200);
  const next = safeAdminPath(form.get("suite"));
  // `redirect` lève une exception : il est appelé hors du try.
  let needsSecondFactor = false;
  try {
    const parsed = loginSchema.safeParse({ email, password: form.get("password") });
    // Deux compteurs : par adresse (balayage) et par adresse + compte visé (bourrage).
    if (!(await enforceRateLimit("staffLoginIp")).allowed) throw new AppError("RATE_LIMITED");
    if (!(await enforceRateLimit("staffLogin", parsed.data?.email ?? email)).allowed) {
      throw new AppError("RATE_LIMITED");
    }
    if (!parsed.success) return { status: "error", message: INVALID, email };
    if (staffLoginAvailability() === "supabase") {
      const outcome = await openSupabaseStaffSession(parsed.data.email, parsed.data.password);
      if (outcome === "invalid") {
        logger.warn("staff.login_failed");
        return { status: "error", message: INVALID, email };
      }
      logger.info("staff.login_password_ok", { mfa: outcome });
      needsSecondFactor = outcome !== "done";
    } else {
      const ok = await openDemoStaffSession(parsed.data.email, parsed.data.password);
      if (!ok) {
        logger.warn("staff.login_failed");
        return { status: "error", message: INVALID, email };
      }
    }
    if (!needsSecondFactor) logger.info("staff.login_succeeded");
  } catch (error) {
    const publicError = toPublicError(error);
    if (publicError.code === "RATE_LIMITED") {
      return {
        status: "error",
        message: "Trop de tentatives. Réessayez dans 15 minutes.",
        email,
      };
    }
    if (publicError.code === "DEMO_RESTRICTED") {
      return {
        status: "error",
        message: "La connexion de l'équipe n'est pas disponible dans cet environnement.",
        email,
      };
    }
    logger.error("staff.login_error");
    return { status: "error", message: publicError.message, email };
  }
  if (needsSecondFactor) {
    redirect(`/admin/connexion/double-authentification?suite=${encodeURIComponent(next)}` as Route);
  }
  redirect(next as Route);
}

export async function staffLogoutAction(): Promise<void> {
  await closeStaffSession();
  redirect("/admin/connexion");
}
