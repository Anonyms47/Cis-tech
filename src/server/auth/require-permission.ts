import "server-only";

import { AppError } from "@/lib/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import type { Permission } from "./permissions";

/**
 * Garde serveur des espaces d'administration : identité vérifiée (getClaims)
 * puis permission évaluée EN BASE via la fonction `has_permission` (SECURITY DEFINER).
 * Aucune décision d'accès ne repose sur le navigateur.
 */
export async function requirePermission(permission: Permission): Promise<{ userId: string }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (error || !userId) throw new AppError("UNAUTHENTICATED");

  const { data: allowed, error: rpcError } = await supabase.rpc("has_permission", {
    required: permission,
  });
  if (rpcError)
    throw new AppError("INTERNAL", "Échec de vérification des permissions.", { cause: rpcError });
  if (allowed !== true) throw new AppError("FORBIDDEN");
  return { userId };
}
