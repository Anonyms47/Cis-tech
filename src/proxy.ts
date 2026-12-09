import { NextResponse, type NextRequest } from "next/server";

import { parseEnv, type Env } from "@/config/env.schema";
import { buildContentSecurityPolicy, createNonce } from "@/config/security-headers";
import { isAuthorized } from "@/lib/security/basic-auth";

/**
 * Proxy (anciennement « middleware ») — Next.js 16. Deux responsabilités :
 *
 * 1. Restriction d'accès RÉELLE des déploiements privés (préproduction / démonstration).
 *    robots.txt et noindex ne constituent PAS une protection d'accès. Depuis la Phase 0.1,
 *    AUCUN chemin n'est exclu : pages, API, fichiers de marque, ressources de build
 *    (`_next/static`, dont le JavaScript contient les textes de la proposition) et
 *    optimiseur d'images exigent l'authentification. Le navigateur renvoie automatiquement
 *    les identifiants aux ressources de même origine.
 *
 * 2. CSP à nonce : un nonce aléatoire par requête, transmis à Next.js (en-tête de requête)
 *    qui l'applique à ses scripts, et renvoyé au navigateur (en-tête de réponse).
 */
let env: Env | undefined;

export function proxy(request: NextRequest) {
  env ??= parseEnv(process.env);

  // Le schéma garantit que ces identifiants existent lorsque APP_ENV=preview.
  const user = env.PREVIEW_BASIC_AUTH_USER;
  const password = env.PREVIEW_BASIC_AUTH_PASSWORD;
  const gateEnabled = env.APP_ENV === "preview" || Boolean(user && password);

  if (gateEnabled && user && password) {
    if (!isAuthorized(request.headers.get("authorization"), { user, password })) {
      return new NextResponse("Accès restreint — démonstration privée.", {
        status: 401,
        headers: {
          "WWW-Authenticate": 'Basic realm="CIS-TECH demo", charset="UTF-8"',
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex, nofollow",
        },
      });
    }
  }

  const nonce = createNonce();
  const csp = buildContentSecurityPolicy({
    isDev: process.env.NODE_ENV === "development",
    supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL,
    nonce,
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  // Tous les chemins : la restriction d'accès ne connaît pas d'exception.
  matcher: ["/:path*"],
};
