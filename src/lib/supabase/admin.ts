import "server-only";

import { createClient } from "@supabase/supabase-js";

import { getServerEnv } from "@/config/env.server";
import { AppError } from "@/lib/errors";

/**
 * Client Supabase à privilèges élevés (clé secrète) : CONTOURNE les politiques RLS.
 * Réservé aux traitements serveur de confiance (webhooks, tâches d'administration).
 * Ne jamais l'utiliser pour servir une requête au nom d'un utilisateur sans contrôle préalable.
 */
export function createSupabaseAdminClient() {
  const env = getServerEnv();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    throw new AppError("INTERNAL", "Client d'administration Supabase non configuré.");
  }
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
