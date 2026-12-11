"use server";

import { cartLinesSchema, type CartQuote } from "@/features/cart/types";
import { quoteLines } from "@/features/cart/server/quote";
import { AppError, toPublicError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { invalidatePublicCatalog } from "@/server/cache/public-cache";
import { enforceRateLimit } from "@/server/security/rate-limit";

import type { PlaceOrderResult } from "./schema";
import { placeGuestOrder } from "./server/place-order";

export type QuoteResult = { ok: true; quote: CartQuote } | { ok: false; message: string };

/** Chiffrage indicatif d'un panier local (identifiants + quantités uniquement). */
export async function quoteCartAction(lines: unknown): Promise<QuoteResult> {
  try {
    if (!(await enforceRateLimit("cartQuote")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = cartLinesSchema.safeParse(lines);
    if (!parsed.success) throw new AppError("VALIDATION");
    return { ok: true, quote: await quoteLines(parsed.data) };
  } catch (error) {
    if (!(error instanceof AppError)) logger.error("cart.quote_failed");
    return { ok: false, message: toPublicError(error).message };
  }
}

/** Commande invitée (démonstration : enregistrée comme fictive, rien n'est transmis). */
export async function placeOrderAction(input: unknown): Promise<PlaceOrderResult> {
  try {
    if (!(await enforceRateLimit("checkout")).allowed) {
      return {
        ok: false,
        reason: "rate_limited",
        message: "Trop de tentatives. Patiente une minute avant de réessayer.",
      };
    }
    const result = await placeGuestOrder(input);
    // Une commande réserve du stock : la disponibilité affichée en boutique est relue.
    if (result.ok) invalidatePublicCatalog();
    return result;
  } catch (error) {
    const publicError = toPublicError(error);
    if (publicError.code === "DEMO_RESTRICTED") {
      return { ok: false, reason: "restricted", message: publicError.message };
    }
    logger.error("checkout.action_failed");
    return { ok: false, reason: "error", message: publicError.message };
  }
}
