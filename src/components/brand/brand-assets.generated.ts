// Fichier GÉNÉRÉ par scripts/brand/build_brand_assets.py — ne pas modifier à la main.
// Statuts : provisional = exploitable, en attente de validation CIS-TECH ;
//           exploration = piste non approuvée ; reference = original, résolution limitée.

export const BRAND_ASSETS = {
  logoPrimaryOnLight: {
    src: "/brand/logos/logo-primary-on-light.png",
    width: 1282,
    height: 874,
    status: "provisional",
  },
  logoPrimaryOnDark: {
    src: "/brand/logos/logo-primary-on-dark.png",
    width: 1367,
    height: 932,
    status: "provisional",
  },
  logoExplorationNavyCyan: {
    src: "/brand/logos/logo-exploration-navy-cyan.png",
    width: 1297,
    height: 845,
    status: "exploration",
  },
  logoOriginalReference: {
    src: "/brand/logos/logo-original-reference.png",
    width: 489,
    height: 328,
    status: "reference",
  },
  symbolOnLight: {
    src: "/brand/symbols/symbol-on-light.png",
    width: 498,
    height: 505,
    status: "provisional",
  },
  symbolOnDark: {
    src: "/brand/symbols/symbol-on-dark.png",
    width: 875,
    height: 889,
    status: "provisional",
  },
  symbolBadge: {
    src: "/brand/symbols/symbol-badge.png",
    width: 498,
    height: 505,
    status: "provisional",
  },
  favicon16: {
    src: "/brand/favicons/favicon-16.png",
    width: 16,
    height: 16,
    status: "provisional",
  },
  favicon32: {
    src: "/brand/favicons/favicon-32.png",
    width: 32,
    height: 32,
    status: "provisional",
  },
  appleTouchIcon: {
    src: "/brand/app-icons/apple-touch-icon.png",
    width: 180,
    height: 180,
    status: "provisional",
  },
  pwaIcon192: {
    src: "/brand/app-icons/icon-192.png",
    width: 192,
    height: 192,
    status: "provisional",
  },
  pwaIcon512: {
    src: "/brand/app-icons/icon-512.png",
    width: 512,
    height: 512,
    status: "provisional",
  },
  pwaIconMaskable: {
    src: "/brand/app-icons/icon-maskable-512.png",
    width: 512,
    height: 512,
    status: "provisional",
  },
} as const;

export type BrandAssetId = keyof typeof BRAND_ASSETS;
