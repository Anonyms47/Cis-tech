import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { isAccessGated, parseEnv, type Env } from "@/config/env.schema";
import { buildContentSecurityPolicy, createNonce } from "@/config/security-headers";
import { isAuthorized } from "@/lib/security/basic-auth";

/**
 * Proxy (anciennement « middleware ») — Next.js 16. Deux responsabilités :
 *
 * 1. Restriction d'accès RÉELLE des déploiements privés (préproduction / démonstration).
 *    robots.txt et noindex ne constituent PAS une protection d'accès. Depuis la Phase 0.1,
 *    aucun chemin n'est exclu, sauf les photos publiques du catalogue (D-032) : pages, API,
 *    fichiers de marque, ressources de build (`_next/static`, dont le JavaScript contient
 *    les textes de la proposition) et optimiseur d'images exigent l'authentification. Le navigateur renvoie automatiquement
 *    les identifiants aux ressources de même origine.
 *
 * 2. CSP à nonce : un nonce aléatoire par requête, transmis à Next.js (en-tête de requête)
 *    qui l'applique à ses scripts, et renvoyé au navigateur (en-tête de réponse).
 */
let env: Env | undefined;

/**
 * Seule exception à la restriction d'accès (D-032) : les photos du catalogue observé,
 * déjà publiques sur le site officiel, au nom haché exact. L'optimiseur d'images de
 * Next.js les relit par une sous-requête interne SANS en-têtes : sans cette exception,
 * aucune photo ne s'afficherait en préproduction. `/_next/image`, les pages, les API,
 * les fichiers de marque et le JavaScript restent protégés.
 */
const PUBLIC_CATALOG_IMAGE = /^\/images\/catalog\/[0-9a-f]{16}\.(?:jpg|png|webp)$/;

export function isGateExempt(pathname: string): boolean {
  return PUBLIC_CATALOG_IMAGE.test(pathname);
}

const isAdminPath = (pathname: string) => pathname === "/admin" || pathname.startsWith("/admin/");

/**
 * Rafraîchit la session Supabase Auth de la console avant le rendu (D-058) : le jeton expiré
 * est renouvelé ici, les Server Components ne pouvant pas écrire de cookies. Les cookies
 * renouvelés sont posés sur la requête (rendu en cours) et renvoyés au navigateur.
 */
async function refreshStaffSession(
  request: NextRequest,
  envValue: Env,
): Promise<{ name: string; value: string; options: Record<string, unknown> }[]> {
  const url = envValue.NEXT_PUBLIC_SUPABASE_URL;
  const key = envValue.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !isAdminPath(request.nextUrl.pathname)) return [];
  const written: { name: string; value: string; options: Record<string, unknown> }[] = [];
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        for (const { name, value, options } of cookiesToSet) {
          request.cookies.set(name, value);
          written.push({ name, value, options: { ...options } });
        }
      },
    },
  });
  try {
    await supabase.auth.getClaims();
  } catch {
    // Service d'authentification indisponible : la page refusera l'accès, rien à renouveler.
  }
  return written;
}

export async function proxy(request: NextRequest) {
  env ??= parseEnv(process.env);

  // Le schéma garantit que ces identifiants existent lorsque APP_ENV=preview.
  const user = env.PREVIEW_BASIC_AUTH_USER;
  const password = env.PREVIEW_BASIC_AUTH_PASSWORD;
  if (isAccessGated(env) && user && password && !isGateExempt(request.nextUrl.pathname)) {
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

  const refreshed = await refreshStaffSession(request, env);

  const nonce = createNonce();
  const csp = buildContentSecurityPolicy({
    isDev: process.env.NODE_ENV === "development",
    httpsOnly: env.NEXT_PUBLIC_APP_URL.startsWith("https:"),
    supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL,
    nonce,
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  // Chemin demandé, pour le retour après connexion de la console (valeur client écrasée).
  requestHeaders.set("x-cis-path", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  for (const { name, value, options } of refreshed) response.cookies.set(name, value, options);
  response.headers.set("Content-Security-Policy", csp);
  if (isAdminPath(request.nextUrl.pathname)) {
    // Console d'équipe : jamais indexée ni conservée par un cache partagé.
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}

export const config = {
  // Tous les chemins ; seule exception de la restriction d'accès : voir isGateExempt (D-032).
  matcher: ["/:path*"],
};
