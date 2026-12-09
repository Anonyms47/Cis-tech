import { SITE } from "@/config/site";
import { cn } from "@/lib/utils/cn";

import { BRAND_MARKS, type BrandMarkId } from "./brand-marks.generated";

/**
 * Logo CIS-TECH — rendu SVG INLINE depuis la géométrie de référence unique
 * (scripts/brand/build_brand_marks.py, docs/BRAND_ASSETS.md).
 *
 * - Couleur : `currentColor` → suit le token `--color-text` de la surface (Obsidian sur fond
 *   clair, blanc sur fond sombre `data-surface="dark"`). Aucune variante n'est à choisir à la main.
 * - Espace réduit : le Brand Symbol bascule automatiquement sur le Micro Mark à ≤ 32 px.
 * - Aucune requête réseau, aucun passage par l'optimiseur d'images, net à toutes les tailles.
 *
 * Statut : reconstruction PROVISOIRE, non approuvée par CIS-TECH. Les variantes rejetées
 * (03 hexagonal, 06 compact) et l'exploration marine/cyan ne sont pas disponibles ici.
 */
export type LogoVariant = "full-signature" | "horizontal" | "compact" | "symbol";

const VARIANT_MARK: Record<LogoVariant, BrandMarkId> = {
  "full-signature": "fullSignature",
  horizontal: "horizontalLockup",
  compact: "compactSignature",
  symbol: "brandSymbol",
};

/** Seuil de lisibilité des détails de l'emblème (bande, connecteurs). */
export const MICRO_MARK_MAX_SIZE = 32;

/** Préréglages par usage (provisoires, à confirmer en phase 1). */
export const LOGO_CONTEXTS = {
  "header-desktop": { variant: "horizontal", height: 40 },
  "header-mobile": { variant: "horizontal", height: 32 },
  "header-compact": { variant: "symbol", height: 32 },
  footer: { variant: "full-signature", height: 144 },
  loader: { variant: "symbol", height: 64 },
} as const satisfies Record<string, { variant: LogoVariant; height: number }>;

export type LogoContext = keyof typeof LOGO_CONTEXTS;

export function resolveLogoMark(variant: LogoVariant, height: number): BrandMarkId {
  if (variant === "symbol" && height <= MICRO_MARK_MAX_SIZE) return "microMark";
  return VARIANT_MARK[variant];
}

type LogoProps = {
  className?: string;
  /** Logo purement décoratif (le nom de la marque est déjà annoncé à proximité). */
  decorative?: boolean;
} & (
  | { context: LogoContext; variant?: never; height?: never }
  | { context?: never; variant: LogoVariant; height: number }
);

export function Logo({ className, decorative = false, ...rest }: LogoProps) {
  const { variant, height } = rest.context ? LOGO_CONTEXTS[rest.context] : rest;
  const id = resolveLogoMark(variant, height);
  const mark = BRAND_MARKS[id];
  const width = Math.round((mark.width / mark.height) * height * 100) / 100;
  const label = variant === "full-signature" ? mark.title : SITE.brandName;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={mark.viewBox}
      width={width}
      height={height}
      className={cn("inline-block shrink-0 select-none", className)}
      fill="currentColor"
      focusable="false"
      data-logo-variant={variant}
      data-logo-mark={id}
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
    >
      {mark.elements.map((element, index) =>
        element.kind === "stroke" ? (
          <path
            key={index}
            d={element.d}
            fill="none"
            stroke="currentColor"
            strokeWidth={element.width}
          />
        ) : (
          <path key={index} d={element.d} fillRule={element.fillRule} />
        ),
      )}
    </svg>
  );
}
