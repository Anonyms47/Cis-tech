import type { NextConfig } from "next";

import { isIndexingAllowed, parseEnv } from "./src/config/env.schema";
import { buildSecurityHeaders } from "./src/config/security-headers";

// Validation au démarrage : une configuration incohérente bloque le build et le serveur.
const env = parseEnv(process.env);
const isDev = process.env.NODE_ENV !== "production";

const supabaseHost = env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(env.NEXT_PUBLIC_SUPABASE_URL).hostname
  : undefined;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  typedRoutes: true,
  // pdfkit lit ses fichiers au démarrage : exécuté tel quel côté serveur, hors bundle.
  serverExternalPackages: ["pdfkit"],
  // Fichiers lus à l'exécution par la route des documents (D-048) : inclus dans le déploiement.
  outputFileTracingIncludes: {
    "/admin/documents/[numero]": [
      "./src/server/documents/fonts/*.ttf",
      "./public/brand/marks/horizontal-lockup-obsidian.svg",
    ],
  },
  experimental: {
    // Import du catalogue (D-051, 2 Mo) et photos produits (D-055, 8 Mo) encodés en
    // multipart ; la limite par défaut (1 Mo) refuserait un fichier valide. Tailles
    // revérifiées côté serveur ; l'envoi de photos est limité en débit (`staffUpload`).
    serverActions: { bodySizeLimit: "9mb" },
  },
  images: {
    formats: ["image/avif", "image/webp"],
    deviceSizes: [360, 414, 640, 768, 1024, 1280, 1536, 1920],
    imageSizes: [32, 48, 64, 96, 128, 192, 256, 384],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    // Images locales optimisables : uniquement le futur répertoire public/images (produits,
    // collections…), sans paramètre de requête. Les fichiers de marque ne passent pas par là.
    // Photos envoyées par l'équipe : WebP produits par le serveur, servis par /media (D-055).
    localPatterns: [
      { pathname: "/images/**", search: "" },
      { pathname: "/media/**", search: "" },
    ],
    // Seul le stockage Supabase PUBLIC du projet est autorisé comme source distante : les
    // compartiments privés (URL signées) ne transitent jamais par l'optimiseur partagé.
    // Pas de SVG via l'optimiseur (dangerouslyAllowSVG reste à false) : les logos sont inline.
    remotePatterns: supabaseHost
      ? [{ protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/**" }]
      : [],
  },
  // La CSP (à nonce, dépendante de la requête) est posée par src/proxy.ts.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: buildSecurityHeaders({
          isDev,
          httpsOnly: env.NEXT_PUBLIC_APP_URL.startsWith("https:"),
          supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL,
          allowIndexing: isIndexingAllowed(env),
        }),
      },
    ];
  },
};

export default nextConfig;
