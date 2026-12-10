"use server";

import { z } from "zod";

import { AppError, toPublicError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { enforceRateLimit } from "@/server/security/rate-limit";

import { listProductsBySlugs } from "./server/catalog";
import type { ProductCard } from "./types";

const slugsSchema = z.array(z.string().regex(/^[a-z0-9-]{1,120}$/)).max(100);

export type FavoritesResult =
  { ok: true; products: ProductCard[] } | { ok: false; message: string };

/** Cartes des favoris locaux (slugs) : uniquement des produits publiés (rôle anon). */
export async function favoriteProductsAction(slugs: unknown): Promise<FavoritesResult> {
  try {
    if (!(await enforceRateLimit("cartQuote")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = slugsSchema.safeParse(slugs);
    if (!parsed.success) throw new AppError("VALIDATION");
    return { ok: true, products: await listProductsBySlugs(parsed.data) };
  } catch (error) {
    if (!(error instanceof AppError)) logger.error("favorites.load_failed");
    return { ok: false, message: toPublicError(error).message };
  }
}
