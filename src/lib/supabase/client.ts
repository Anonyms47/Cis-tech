"use client";

import { createBrowserClient } from "@supabase/ssr";

import { publicEnv } from "@/config/env.client";

/** Client Supabase navigateur — clé publishable uniquement, soumis aux politiques RLS. */
export function createSupabaseBrowserClient() {
  if (!publicEnv.supabaseUrl || !publicEnv.supabasePublishableKey) {
    throw new Error("Supabase n'est pas configuré (voir docs/ENVIRONMENTS.md).");
  }
  return createBrowserClient(publicEnv.supabaseUrl, publicEnv.supabasePublishableKey);
}
