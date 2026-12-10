import type { MetadataRoute } from "next";

import { SITE } from "@/config/site";

/**
 * Manifeste PWA servi par un Route Handler (et non par la convention `app/manifest.ts`) :
 * Next.js n'ajoute `crossorigin="use-credentials"` à son lien que sur une préproduction
 * Vercel (`VERCEL_ENV`). Notre préproduction est protégée par Basic Auth quel que soit
 * l'hébergeur. Le lien est posé dans `src/app/layout.tsx` avec `crossOrigin="use-credentials"`,
 * et seulement si l'accès est libre (D-045) : WebKit ne répond pas au défi Basic Auth pour un
 * manifeste.
 */
const manifest: MetadataRoute.Manifest = {
  name: SITE.brandName,
  short_name: SITE.brandName,
  description: SITE.tagline,
  lang: "fr",
  start_url: "/",
  display: "standalone",
  background_color: "#ffffff",
  theme_color: "#ffffff",
  icons: [
    { src: "/brand/app-icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/brand/app-icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    {
      src: "/brand/app-icons/icon-maskable-512.png",
      sizes: "512x512",
      type: "image/png",
      purpose: "maskable",
    },
  ],
};

export const dynamic = "force-static";

export function GET(): Response {
  return Response.json(manifest, {
    headers: { "Content-Type": "application/manifest+json; charset=utf-8" },
  });
}
