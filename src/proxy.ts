import { NextResponse, type NextRequest } from "next/server";

import { parseEnv, type Env } from "@/config/env.schema";
import { isAuthorized } from "@/lib/security/basic-auth";

/**
 * Proxy (anciennement « middleware ») — Next.js 16.
 * Restreint réellement l'accès aux déploiements de préproduction / démonstration.
 * robots.txt et noindex ne constituent PAS une protection d'accès.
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

  return NextResponse.next();
}

export const config = {
  // Exclusions : ressources de build et fichiers de marque statiques (logos, icônes),
  // non confidentiels et indispensables à l'optimiseur next/image, dont les requêtes
  // internes ne portent pas l'en-tête d'authentification. Pages, API, laboratoire et
  // manifeste restent protégés. Ne JAMAIS placer de contenu confidentiel dans public/.
  matcher: ["/((?!_next/static|_next/image|brand/).*)"],
};
