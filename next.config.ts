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
  images: {
    formats: ["image/avif", "image/webp"],
    deviceSizes: [360, 414, 640, 768, 1024, 1280, 1536, 1920],
    imageSizes: [32, 48, 64, 96, 128, 192, 256, 384],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    // Seul le stockage Supabase du projet est autorisé comme source distante.
    remotePatterns: supabaseHost
      ? [{ protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/**" }]
      : [],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: buildSecurityHeaders({
          isDev,
          supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL,
          allowIndexing: isIndexingAllowed(env),
        }),
      },
    ];
  },
};

export default nextConfig;
