"use server";

import { revalidatePath } from "next/cache";

import { invalidatePublicCatalog } from "@/server/cache/public-cache";
import { z } from "zod";

import { AppError, toPublicError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { requirePermission } from "@/server/auth/require-permission";
import { enforceRateLimit } from "@/server/security/rate-limit";

import {
  applyImport,
  ImportFileError,
  type ImportReport,
  readImportFile,
  setImportMapping,
  stageImport,
} from "./server/import";

/**
 * Actions de l'import du catalogue (AD-02, D-051) : limitation de débit, permission
 * `catalog.write` relue en base, validation ; les fonctions SQL revérifient tout. Le
 * contenu du fichier n'est jamais journalisé.
 */

export type ImportActionResult =
  | { ok: true; batchId?: string; report?: ImportReport }
  | { ok: false; message: string; stale?: boolean };

function failure(error: unknown, event: string): ImportActionResult {
  if (error instanceof ImportFileError) return { ok: false, message: error.message };
  if (!(error instanceof AppError)) logger.error(event);
  return { ok: false, message: toPublicError(error).message };
}

export async function uploadImportAction(formData: FormData): Promise<ImportActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const { userId } = await requirePermission("catalog.write");
    const file = formData.get("fichier");
    if (!(file instanceof File))
      return { ok: false, message: "Choisissez un fichier .csv ou .xlsx." };
    const parsed = await readImportFile(file);
    const batchId = await stageImport(userId, file.name || "import", parsed);
    logger.info("admin.catalog_import_staged", { kind: parsed.kind, rows: parsed.rows.length });
    return { ok: true, batchId };
  } catch (error) {
    return failure(error, "admin.catalog_import_upload_failed");
  }
}

const mappingSchema = z.object({
  batchId: z.uuid(),
  mapping: z.record(z.string().max(32), z.union([z.string().max(4), z.number().int()])),
});

export async function setImportMappingAction(input: unknown): Promise<ImportActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = mappingSchema.safeParse(input);
    if (!parsed.success) throw new AppError("VALIDATION");
    const { userId } = await requirePermission("catalog.write");
    const done = await setImportMapping(userId, parsed.data.batchId, parsed.data.mapping);
    if (!done) return { ok: false, message: "Import introuvable ou déjà appliqué." };
    revalidatePath("/admin/catalogue/import");
    return { ok: true };
  } catch (error) {
    return failure(error, "admin.catalog_import_mapping_failed");
  }
}

const applySchema = z.object({ batchId: z.uuid(), hash: z.string().regex(/^[0-9a-f]{64}$/) });

export async function applyImportAction(input: unknown): Promise<ImportActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = applySchema.safeParse(input);
    if (!parsed.success) throw new AppError("VALIDATION");
    const { userId } = await requirePermission("catalog.write");
    const outcome = await applyImport(userId, parsed.data.batchId, parsed.data.hash);
    revalidatePath("/admin/catalogue/import");
    if (!outcome.ok) return outcome;
    revalidatePath("/admin/catalogue");
    revalidatePath("/", "layout");
    invalidatePublicCatalog();
    logger.info("admin.catalog_import_applied", {
      created: outcome.report.counts.create,
      updated: outcome.report.counts.update,
      rejected: outcome.report.counts.reject,
      replayed: outcome.report.replayed ?? false,
    });
    return { ok: true, report: outcome.report };
  } catch (error) {
    return failure(error, "admin.catalog_import_apply_failed");
  }
}
