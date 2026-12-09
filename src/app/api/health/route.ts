import { NextResponse } from "next/server";

import { isIndexingAllowed, isSupabaseConfigured } from "@/config/env.schema";
import { getServerEnv } from "@/config/env.server";

export const dynamic = "force-dynamic";

/**
 * Sonde de santé. N'expose AUCUNE valeur de configuration : uniquement des indicateurs
 * booléens non sensibles, utiles aux tests et à la supervision.
 */
export function GET() {
  const env = getServerEnv();
  return NextResponse.json(
    {
      status: "ok",
      environment: env.APP_ENV,
      demoMode: env.DEMO_MODE,
      indexingAllowed: isIndexingAllowed(env),
      supabaseConfigured: isSupabaseConfigured(env),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
