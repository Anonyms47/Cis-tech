"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { AppError, toPublicError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { requirePermission } from "@/server/auth/require-permission";
import { enforceRateLimit } from "@/server/security/rate-limit";

import { addOrderNote, assignOrder, transitionOrder } from "./server/admin-orders";

export type OrderActionResult = { ok: true } | { ok: false; message: string; stale?: boolean };

const transitionSchema = z.object({
  orderId: z.uuid(),
  orderNumber: z.string().regex(/^CT-\d{4}-\d{6}$/),
  axis: z.enum(["commercial", "fulfillment", "payment"]),
  to: z.string().regex(/^[a-z_]{2,40}$/),
  expectedVersion: z.number().int().min(1),
  reason: z
    .string()
    .trim()
    .max(500)
    .transform((v) => (v === "" ? null : v))
    .nullable(),
});

const REFUND_TARGETS = new Set(["refunding", "refunded", "partially_refunded"]);

/**
 * Transition d'état d'une commande. Effets de stock, historique et contrôle de version
 * sont appliqués par `public.order_transition` dans une seule transaction.
 * En démonstration, aucune notification n'est envoyée (aucun canal réel n'est branché).
 */
export async function transitionOrderAction(input: unknown): Promise<OrderActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = transitionSchema.safeParse(input);
    if (!parsed.success) throw new AppError("VALIDATION");
    const { userId } = await requirePermission(
      parsed.data.axis === "payment" && REFUND_TARGETS.has(parsed.data.to)
        ? "payments.refund"
        : "orders.manage",
    );
    const outcome = await transitionOrder(userId, parsed.data);
    revalidatePath(`/admin/commandes/${parsed.data.orderNumber}`);
    revalidatePath("/admin/commandes");
    revalidatePath("/admin");
    if (!outcome.ok) {
      return {
        ok: false,
        message: outcome.message,
        stale: outcome.reason === "version_conflict" || outcome.reason === "invalid_transition",
      };
    }
    logger.info("admin.order_transition", { axis: parsed.data.axis, to: parsed.data.to });
    return { ok: true };
  } catch (error) {
    if (!(error instanceof AppError)) logger.error("admin.order_transition_failed");
    return { ok: false, message: toPublicError(error).message };
  }
}

const noteSchema = z.object({
  orderId: z.uuid(),
  orderNumber: z.string().regex(/^CT-\d{4}-\d{6}$/),
  note: z.string().trim().min(1).max(500),
});

export async function addOrderNoteAction(input: unknown): Promise<OrderActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = noteSchema.safeParse(input);
    if (!parsed.success) throw new AppError("VALIDATION");
    const { userId } = await requirePermission("orders.manage");
    const ok = await addOrderNote(userId, parsed.data.orderId, parsed.data.note);
    revalidatePath(`/admin/commandes/${parsed.data.orderNumber}`);
    return ok ? { ok: true } : { ok: false, message: "La note n'a pas pu être enregistrée." };
  } catch (error) {
    if (!(error instanceof AppError)) logger.error("admin.order_note_failed");
    return { ok: false, message: toPublicError(error).message };
  }
}

const assignSchema = z.object({
  orderId: z.uuid(),
  orderNumber: z.string().regex(/^CT-\d{4}-\d{6}$/),
  assignee: z.uuid().nullable(),
  expectedVersion: z.number().int().min(1),
});

/**
 * Affectation d'une commande à un membre de l'équipe (ou désaffectation). La base vérifie
 * les droits, l'éligibilité du membre, l'état de la commande et la version (D-046).
 */
export async function assignOrderAction(input: unknown): Promise<OrderActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = assignSchema.safeParse(input);
    if (!parsed.success) throw new AppError("VALIDATION");
    const { userId } = await requirePermission("orders.manage");
    const outcome = await assignOrder(userId, parsed.data);
    revalidatePath(`/admin/commandes/${parsed.data.orderNumber}`);
    revalidatePath("/admin/commandes");
    revalidatePath("/admin");
    if (!outcome.ok) {
      return { ok: false, message: outcome.message, stale: outcome.reason === "version_conflict" };
    }
    logger.info("admin.order_assign", { changed: outcome.changed });
    return { ok: true };
  } catch (error) {
    if (!(error instanceof AppError)) logger.error("admin.order_assign_failed");
    return { ok: false, message: toPublicError(error).message };
  }
}
