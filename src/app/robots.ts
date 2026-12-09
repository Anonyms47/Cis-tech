import type { MetadataRoute } from "next";

import { isIndexingAllowed } from "@/config/env.schema";
import { getServerEnv } from "@/config/env.server";

/**
 * robots.txt — tant que l'indexation n'est pas explicitement autorisée (production,
 * hors démonstration), tout est interdit. Rappel : robots.txt n'est PAS une protection
 * d'accès ; la restriction réelle est assurée par src/proxy.ts.
 */
export default function robots(): MetadataRoute.Robots {
  const env = getServerEnv();
  if (!isIndexingAllowed(env)) {
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  }
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/compte/", "/admin/", "/lab"] }],
    sitemap: new URL("/sitemap.xml", env.NEXT_PUBLIC_APP_URL).toString(),
  };
}
