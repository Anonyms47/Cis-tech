"use server";

import { revalidatePath } from "next/cache";

import { invalidatePublicCatalog } from "@/server/cache/public-cache";
import { z } from "zod";

import { getServerEnv } from "@/config/env.server";
import { AppError, toPublicError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { requirePermission } from "@/server/auth/require-permission";
import { requireRealOperation } from "@/server/demo/guard";
import { enforceRateLimit } from "@/server/security/rate-limit";

import { quickSaleSchema } from "./rules";
import { createQuickSale, searchSellableVariants, type SellableVariant } from "./server/quick-sale";

export type SearchResult = { ok: true; items: SellableVariant[] } | { ok: false; message: string };

export async function searchSellableAction(query: unknown): Promise<SearchResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const q = z.string().max(80).safeParse(query);
    if (!q.success) throw new AppError("VALIDATION");
    const { userId } = await requirePermission("orders.manage");
    return { ok: true, items: await searchSellableVariants(userId, q.data) };
  } catch (error) {
    if (!(error instanceof AppError)) logger.error("admin.quick_sale_search_failed");
    return { ok: false, message: toPublicError(error).message };
  }
}

export type QuickSaleResult =
  | { ok: true; orderNumber: string; isDemo: boolean }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

/**
 * Vente rapide : validation Zod, permission `orders.manage`, puis `public.quick_sale`
 * (même moteur que la boutique). Hors démonstration, l'opération réelle doit être
 * autorisée par le serveur ET par le paramètre `orders.real_orders_enabled` en base.
 */
export async function quickSaleAction(input: unknown): Promise<QuickSaleResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const { userId } = await requirePermission("orders.manage");
    if (!getServerEnv().DEMO_MODE) requireRealOperation("orders");
    const parsed = quickSaleSchema.safeParse(input);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        fieldErrors[key] ??= issue.message;
      }
      return { ok: false, message: "Certaines informations sont à corriger.", fieldErrors };
    }
    const outcome = await createQuickSale(userId, parsed.data);
    if (!outcome.ok) return { ok: false, message: outcome.message };
    revalidatePath("/admin/commandes");
    revalidatePath("/admin/stock");
    invalidatePublicCatalog();
    revalidatePath("/admin");
    logger.info("admin.quick_sale", {
      channel: parsed.data.channel,
      handover: parsed.data.handover,
      replayed: outcome.replayed,
      demo: outcome.isDemo,
    });
    return { ok: true, orderNumber: outcome.orderNumber, isDemo: outcome.isDemo };
  } catch (error) {
    if (!(error instanceof AppError)) logger.error("admin.quick_sale_failed");
    return { ok: false, message: toPublicError(error).message };
  }
}
