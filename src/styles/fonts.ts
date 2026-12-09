import localFont from "next/font/local";

/**
 * Typographies retenues (décision D-005, docs/DESIGN_SYSTEM.md), toutes sous licence SIL OFL 1.1 :
 *   - Manrope : interface et texte courant (lisibilité aux petites tailles, chiffres tabulaires
 *     `tnum` pour les prix et caractéristiques) ;
 *   - Space Grotesk : titres et accroches éditoriales.
 * IBM Plex Mono reste FACULTATIVE (données techniques) : non installée tant qu'aucun écran ne l'exige.
 *
 * Auto-hébergées (Fontsource) : aucune requête vers un service tiers, build reproductible.
 * Sous-ensemble « latin » : couvre le français (é, à, ç, œ…) et l'espace fine insécable
 * (U+202F) utilisée par le formatage des montants.
 */
export const manrope = localFont({
  src: "../../node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2",
  variable: "--font-manrope",
  weight: "200 800",
  display: "swap",
  preload: true,
  adjustFontFallback: "Arial",
});

export const spaceGrotesk = localFont({
  src: "../../node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2",
  variable: "--font-space-grotesk",
  weight: "300 700",
  display: "swap",
  preload: true,
  adjustFontFallback: "Arial",
});
