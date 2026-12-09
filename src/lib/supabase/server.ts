import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { getServerEnv } from "@/config/env.server";
import { AppError } from "@/lib/errors";

/**
 * Client Supabase serveur lié à la session de l'utilisateur (cookies).
 * Soumis aux politiques RLS. Pour vérifier l'identité, utiliser `auth.getClaims()`
 * (signature JWT vérifiée) et jamais `getSession()` côté serveur.
 */
export async function createSupabaseServerClient() {
  const env = getServerEnv();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    throw new AppError("INTERNAL", "Supabase n'est pas configuré.");
  }
  const cookieStore = await cookies();
  return createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (cookiesToSet) => {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Appel depuis un Server Component : le rafraîchissement est assuré ailleurs.
          }
        },
      },
    },
  );
}
