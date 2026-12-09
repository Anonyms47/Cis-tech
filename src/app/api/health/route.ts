import { NextResponse } from "next/server";

import { isIndexingAllowed, isSupabaseConfigured } from "@/config/env.schema";
import { getServerEnv } from "@/config/env.server";

export const dynamic = "force-dynamic";

/**
 * Sonde de santé. N'expose AUCUNE valeur de configuration.
 * - Production : statut seul (aucune information exploitable par un tiers).
 * - Développement / préproduction (derrière la restriction d'accès) : indicateurs booléens
 *   non sensibles, utiles aux tests et à la supervision.
 */
export function GET() {
  const env = getServerEnv();
  const headers = { "Cache-Control": "no-store" };
  if (env.APP_ENV === "production") return NextResponse.json({ status: "ok" }, { headers });
  return NextResponse.json(
    {
      status: "ok",
      environment: env.APP_ENV,
      demoMode: env.DEMO_MODE,
      indexingAllowed: isIndexingAllowed(env),
      supabaseConfigured: isSupabaseConfigured(env),
    },
    { headers },
  );
}
