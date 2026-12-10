import "server-only";

import { AppError } from "@/lib/errors";

import type { Permission } from "./permissions";
import { getStaffSession, type StaffSession } from "./staff";

/**
 * Garde serveur des actions d'administration. L'identité est fournie par l'adaptateur
 * (Supabase Auth ou session de démonstration signée, D-028) ; la permission est évaluée
 * sur le contexte relu EN BASE à chaque requête. Les fonctions SQL et les politiques RLS
 * la vérifient une seconde fois : aucune décision d'accès ne repose sur le navigateur.
 */
export async function requirePermission(
  permission: Permission,
): Promise<{ userId: string; session: StaffSession }> {
  const session = await getStaffSession();
  if (!session) throw new AppError("UNAUTHENTICATED");
  if (!session.permissions.has(permission)) throw new AppError("FORBIDDEN");
  return { userId: session.userId, session };
}
