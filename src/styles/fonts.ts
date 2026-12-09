import localFont from "next/font/local";

/**
 * Typographies PROVISOIRES (décision D-005, docs/DESIGN_SYSTEM.md) — licence SIL OFL 1.1.
 * Auto-hébergées (Fontsource) : aucune requête vers un service tiers, build reproductible.
 * Sous-ensemble « latin » : couvre le français (é, à, ç, œ…) et l'espace fine insécable
 * (U+202F) utilisée par le formatage des montants.
 */
export const inter = localFont({
  src: "../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  variable: "--font-inter",
  weight: "100 900",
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
