import Image from "next/image";

import { SITE } from "@/config/site";
import { cn } from "@/lib/utils/cn";

import { BRAND_ASSETS, type BrandAssetId } from "./brand-assets.generated";

/**
 * Logo CIS-TECH — sélectionne une variante VALIDÉE TECHNIQUEMENT selon le contexte.
 * Les variantes rejetées (03 hexagonal, 06 compact) et l'exploration marine/cyan
 * ne sont pas sélectionnables ici. Voir docs/BRAND_ASSETS.md.
 *
 * Lisibilité : le slogan du lockup complet devient illisible sous ~96 px de hauteur.
 * Aucune version « sans slogan » n'existe dans le pack fourni (décision ouverte D-004).
 */
export type LogoSurface = "light" | "dark";
export type LogoVariant = "full" | "symbol" | "badge";

const VARIANTS: Record<LogoVariant, Record<LogoSurface, BrandAssetId>> = {
  full: { light: "logoPrimaryOnLight", dark: "logoPrimaryOnDark" },
  symbol: { light: "symbolOnLight", dark: "symbolOnDark" },
  // Emblème avec réserves blanches opaques : lisible sur tout fond (chargement, avatars).
  badge: { light: "symbolBadge", dark: "symbolBadge" },
};

/** Préréglages par usage (provisoires, à confirmer en phase 1). */
export const LOGO_CONTEXTS = {
  "header-desktop": { variant: "full", height: 56 },
  "header-mobile": { variant: "symbol", height: 36 },
  footer: { variant: "full", height: 112 },
  loader: { variant: "badge", height: 64 },
} as const satisfies Record<string, { variant: LogoVariant; height: number }>;

export type LogoContext = keyof typeof LOGO_CONTEXTS;

export function resolveLogoAsset(variant: LogoVariant, surface: LogoSurface) {
  return BRAND_ASSETS[VARIANTS[variant][surface]];
}

type LogoProps = {
  surface?: LogoSurface;
  className?: string;
  /** Prioriser le chargement (logo au-dessus de la ligne de flottaison). */
  preload?: boolean;
  /** Si le logo est purement décoratif (nom déjà présent à proximité). */
  decorative?: boolean;
} & (
  | { context: LogoContext; variant?: never; height?: never }
  | { context?: never; variant: LogoVariant; height: number }
);

export function Logo({
  surface = "light",
  className,
  preload = false,
  decorative = false,
  ...rest
}: LogoProps) {
  const { variant, height } = rest.context ? LOGO_CONTEXTS[rest.context] : rest;
  const asset = resolveLogoAsset(variant, surface);
  const width = Math.round((asset.width / asset.height) * height);
  return (
    <Image
      src={asset.src}
      width={width}
      height={height}
      alt={decorative ? "" : SITE.brandName}
      preload={preload}
      className={cn("h-auto max-w-full select-none", className)}
      style={{ width, height: "auto" }}
      data-logo-variant={variant}
      data-logo-surface={surface}
      draggable={false}
    />
  );
}
