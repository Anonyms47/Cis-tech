"use server";

import { z } from "zod";

import { isLabEnabled } from "@/config/env.schema";
import { getServerEnv } from "@/config/env.server";
import { normalizeSenegalPhone } from "@/lib/locale/phone";
import { enforceRateLimit } from "@/server/security/rate-limit";

export interface PhoneCheckState {
  status: "idle" | "valid" | "invalid";
  message: string;
}

const MESSAGES = {
  empty: "Veuillez saisir un numéro.",
  invalid: "Numéro sénégalais invalide.",
  foreign: "Seuls les numéros sénégalais (+221) sont acceptés.",
  unsupported_type: "Type de numéro non pris en charge.",
} as const;

const inputSchema = z.object({ phone: z.string().max(32) });

/** Démonstration de validation CÔTÉ SERVEUR (aucune donnée n'est stockée). */
export async function checkPhoneAction(
  _prev: PhoneCheckState,
  formData: FormData,
): Promise<PhoneCheckState> {
  // La Server Action est un endpoint public : elle revérifie elle-même son autorisation.
  if (!isLabEnabled(getServerEnv())) return { status: "invalid", message: "Indisponible." };
  if (!(await enforceRateLimit("labTool")).allowed) {
    return { status: "invalid", message: "Trop de requêtes, réessayez dans une minute." };
  }
  const parsed = inputSchema.safeParse({ phone: formData.get("phone") ?? "" });
  if (!parsed.success) return { status: "invalid", message: MESSAGES.invalid };
  const result = normalizeSenegalPhone(parsed.data.phone);
  if (!result.ok) return { status: "invalid", message: MESSAGES[result.reason] };
  const kind = result.phone.type === "mobile" ? "mobile" : "fixe";
  return {
    status: "valid",
    message: `Valide (${kind}) — ${result.phone.e164} · ${result.phone.national}`,
  };
}
