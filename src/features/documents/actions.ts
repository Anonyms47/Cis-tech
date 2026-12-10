"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { AppError, toPublicError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { requirePermission } from "@/server/auth/require-permission";
import { DOCUMENT_KINDS } from "./kinds";
import { enforceRateLimit } from "@/server/security/rate-limit";

import { issueOrderDocument, voidOrderDocument } from "./server/documents";

export type DocumentActionResult =
  { ok: true; number: string; created: boolean } | { ok: false; message: string };

const orderNumber = z.string().regex(/^CT-\d{4}-\d{6}$/);

const issueSchema = z.object({
  orderId: z.uuid(),
  orderNumber,
  kind: z.enum(DOCUMENT_KINDS),
});

/**
 * Émission d'un document. Conditions (étape, paiement vérifié), numérotation et contenu figé
 * sont appliqués par `public.order_document_issue` dans une seule transaction (D-048).
 */
export async function issueDocumentAction(input: unknown): Promise<DocumentActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = issueSchema.safeParse(input);
    if (!parsed.success) throw new AppError("VALIDATION");
    const { userId } = await requirePermission("orders.manage");
    const outcome = await issueOrderDocument(userId, parsed.data.orderId, parsed.data.kind);
    revalidatePath(`/admin/commandes/${parsed.data.orderNumber}`);
    if (outcome.ok) logger.info("admin.document_issued", { kind: parsed.data.kind });
    return outcome;
  } catch (error) {
    if (!(error instanceof AppError)) logger.error("admin.document_issue_failed");
    return { ok: false, message: toPublicError(error).message };
  }
}

const voidSchema = z.object({
  documentId: z.uuid(),
  orderNumber,
  reason: z.string().trim().min(1).max(500),
});

export async function voidDocumentAction(input: unknown): Promise<DocumentActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = voidSchema.safeParse(input);
    if (!parsed.success) throw new AppError("VALIDATION");
    const { userId } = await requirePermission("orders.manage");
    const outcome = await voidOrderDocument(userId, parsed.data.documentId, parsed.data.reason);
    revalidatePath(`/admin/commandes/${parsed.data.orderNumber}`);
    if (outcome.ok) logger.info("admin.document_voided");
    return outcome;
  } catch (error) {
    if (!(error instanceof AppError)) logger.error("admin.document_void_failed");
    return { ok: false, message: toPublicError(error).message };
  }
}
