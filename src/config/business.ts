/**
 * Numéros publics de CIS-TECH relevés sur leur site (dossier maître,
 * `data/public_reference.json`, non vérifiés). Ils ne doivent JAMAIS être contactés
 * depuis la démonstration : ni comme numéro de test, ni dans un lien WhatsApp.
 * « +22176131803 » est reproduit tel qu'observé (un chiffre semble manquer).
 */
export const CIS_TECH_PUBLIC_NUMBERS: readonly string[] = [
  "+221764448100",
  "+221776252837",
  "+22176131803",
];

function digitsOf(value: string): string {
  return value.replace(/\D/g, "").replace(/^00/, "");
}

/** Vrai si le numéro correspond (ou ressemble de près) à un numéro public de CIS-TECH. */
export function isCisTechPublicNumber(value: string): boolean {
  const digits = digitsOf(value);
  return CIS_TECH_PUBLIC_NUMBERS.some((known) => {
    const knownDigits = digitsOf(known);
    const local = knownDigits.replace(/^221/, "");
    return digits === knownDigits || digits === local || digits.endsWith(local);
  });
}
