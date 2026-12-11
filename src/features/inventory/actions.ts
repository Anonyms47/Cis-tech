"use server";

import { revalidatePath } from "next/cache";

import { invalidatePublicCatalog } from "@/server/cache/public-cache";

import { AppError, toPublicError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { requirePermission } from "@/server/auth/require-permission";
import { enforceRateLimit } from "@/server/security/rate-limit";

import { adjustStock } from "./server/stock";
import { adjustStockSchema, signedDelta } from "./stock-rules";

export type AdjustStockResult =
  | { ok: true; onHand: number; available: number }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

/** Ajustement manuel (réception, correction, casse) : motif écrit, idempotent, journalisé. */
export async function adjustStockAction(input: unknown): Promise<AdjustStockResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = adjustStockSchema.safeParse(input);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        fieldErrors[key] ??= issue.message;
      }
      return { ok: false, message: "Vérifiez les champs signalés.", fieldErrors };
    }
    const { userId } = await requirePermission("inventory.adjust");
    const outcome = await adjustStock(userId, {
      variantId: parsed.data.variantId,
      delta: signedDelta(parsed.data),
      reason: parsed.data.reason,
      note: parsed.data.note,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    revalidatePath("/admin/stock");
    invalidatePublicCatalog();
    revalidatePath("/admin");
    if (outcome.ok) logger.info("admin.stock_adjusted", { reason: parsed.data.reason });
    return outcome;
  } catch (error) {
    if (!(error instanceof AppError)) logger.error("admin.stock_adjust_failed");
    return { ok: false, message: toPublicError(error).message };
  }
}
