"use server";

import { AppError, toPublicError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getStaffSession } from "@/server/auth/staff";
import { enforceRateLimit } from "@/server/security/rate-limit";

import { type SearchGroup, searchQuerySchema } from "./rules";
import { globalSearch } from "./server/search";

export type AdminSearchResult =
  { ok: true; groups: SearchGroup[] } | { ok: false; message: string };

/**
 * Recherche globale de la console (AD-01, D-050) : limitation de débit, validation Zod,
 * session d'équipe relue en base ; chaque groupe exige sa permission de lecture et la
 * requête passe par RLS. Le terme recherché n'est JAMAIS journalisé (il peut s'agir
 * d'un numéro de téléphone ou d'un nom de client).
 */
export async function adminSearchAction(input: unknown): Promise<AdminSearchResult> {
  try {
    if (!(await enforceRateLimit("staffSearch")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = searchQuerySchema.safeParse(input);
    if (!parsed.success) throw new AppError("VALIDATION");
    const session = await getStaffSession();
    if (!session) throw new AppError("UNAUTHENTICATED");
    return { ok: true, groups: await globalSearch(session, parsed.data) };
  } catch (error) {
    if (!(error instanceof AppError)) logger.error("admin.search_failed");
    return { ok: false, message: toPublicError(error).message };
  }
}
