/**
 * Variables publiques exposées au navigateur. Next.js remplace ces références
 * statiquement au build : elles doivent être écrites littéralement.
 * Aucune valeur sensible ne doit apparaître ici.
 */
export const publicEnv = {
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabasePublishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
} as const;
