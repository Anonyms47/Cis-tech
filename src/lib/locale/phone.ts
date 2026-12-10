/**
 * Numéros de téléphone sénégalais (indicatif +221).
 *
 * S'appuie sur les métadonnées maintenues de libphonenumber-js (plan de numérotation)
 * plutôt que sur une liste de préfixes codée en dur. Format de stockage : E.164.
 * Usage serveur prioritaire (validation faisant foi) ; le poids des métadonnées « max »
 * ne doit pas être chargé dans les bundles client sans nécessité.
 */
import { parsePhoneNumberFromString } from "libphonenumber-js/max";

export type SenegalPhoneType = "mobile" | "fixed";

export interface NormalizedPhone {
  /** Format E.164, ex. « +221771234567 ». */
  e164: string;
  /** Affichage national lisible, ex. « 77 123 45 67 ». */
  national: string;
  type: SenegalPhoneType;
}

export type PhoneResult =
  | { ok: true; phone: NormalizedPhone }
  | { ok: false; reason: "empty" | "invalid" | "foreign" | "unsupported_type" };

export function normalizeSenegalPhone(input: string): PhoneResult {
  const raw = input.trim();
  if (raw === "") return { ok: false, reason: "empty" };
  // Tolère le préfixe international « 00221 ».
  const prepared = raw.replace(/^00/, "+");
  const parsed = parsePhoneNumberFromString(prepared, "SN");
  if (!parsed?.isValid()) return { ok: false, reason: "invalid" };
  if (parsed.country !== "SN") return { ok: false, reason: "foreign" };
  const type = parsed.getType();
  let normalizedType: SenegalPhoneType;
  if (type === "MOBILE") normalizedType = "mobile";
  else if (type === "FIXED_LINE") normalizedType = "fixed";
  else return { ok: false, reason: "unsupported_type" };
  return {
    ok: true,
    phone: { e164: parsed.number, national: parsed.formatNational(), type: normalizedType },
  };
}

/** Un numéro de contact pour la livraison / WhatsApp doit être un mobile sénégalais. */
export function isSenegalMobile(input: string): boolean {
  const result = normalizeSenegalPhone(input);
  return result.ok && result.phone.type === "mobile";
}

/** Affichage lisible d'un numéro stocké (« +221 77 000 01 11 ») ; inchangé s'il n'est pas sénégalais. */
export function formatPhoneDisplay(e164: string): string {
  const result = normalizeSenegalPhone(e164);
  return result.ok ? `+221 ${result.phone.national}` : e164;
}
