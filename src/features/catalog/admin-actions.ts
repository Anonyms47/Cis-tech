"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { AppError, toPublicError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { requirePermission } from "@/server/auth/require-permission";
import { enforceRateLimit } from "@/server/security/rate-limit";

import {
  costSchema,
  PRODUCT_STATUSES,
  productCreateSchema,
  productInfoSchema,
  variantSchema,
} from "./admin-rules";
import {
  type CatalogFailure,
  createProduct,
  saveVariant,
  setProductStatus,
  setVariantCost,
  updateProduct,
} from "./server/admin-catalog";

/**
 * Actions de la console catalogue (AD-02, D-049). Chaque action : limitation de débit,
 * validation Zod, permission relue en base ; la fonction SQL revérifie permission,
 * version, règles de publication et provenance.
 */

export type CatalogActionResult =
  | { ok: true; id?: string; version?: number; isDemo?: boolean; sku?: string }
  | { ok: false; message: string; fieldErrors?: Record<string, string>; conflict?: boolean };

function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    fieldErrors[key] ??= issue.message;
  }
  return fieldErrors;
}

function invalid(error: z.ZodError): CatalogActionResult {
  return { ok: false, message: "Vérifiez les champs signalés.", fieldErrors: fieldErrorsOf(error) };
}

function revalidateCatalog(productId?: string, slug?: string) {
  revalidatePath("/admin/catalogue");
  if (productId) revalidatePath(`/admin/catalogue/${productId}`);
  // La boutique relit le catalogue : fiche, listes et accueil.
  if (slug) revalidatePath(`/produits/${slug}`);
  // Listes, univers, collections, recherche et accueil lisent le catalogue publié.
  revalidatePath("/", "layout");
}

function failure(error: unknown, event: string): CatalogActionResult {
  if (!(error instanceof AppError)) logger.error(event);
  return { ok: false, message: toPublicError(error).message };
}

function fromOutcome(outcome: CatalogFailure): CatalogActionResult {
  return {
    ok: false,
    message: outcome.message,
    conflict: outcome.conflict ?? false,
    ...(outcome.field ? { fieldErrors: { [outcome.field]: outcome.message } } : {}),
  };
}

const ref = z.object({
  productId: z.uuid(),
  version: z.number().int().min(1),
  slug: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .max(120),
});

export async function createProductAction(input: unknown): Promise<CatalogActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = productCreateSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { userId } = await requirePermission("catalog.write");
    const outcome = await createProduct(userId, parsed.data);
    if (!outcome.ok) return fromOutcome(outcome);
    revalidateCatalog();
    logger.info("admin.catalog_product_created", { demo: outcome.isDemo });
    return { ok: true, id: outcome.id, isDemo: outcome.isDemo };
  } catch (error) {
    return failure(error, "admin.catalog_create_failed");
  }
}

export async function updateProductAction(input: unknown): Promise<CatalogActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsedRef = ref.safeParse(input);
    if (!parsedRef.success) throw new AppError("VALIDATION");
    const parsed = productInfoSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { userId } = await requirePermission("catalog.write");
    const { productId, version, slug } = parsedRef.data;
    const outcome = await updateProduct(userId, productId, version, parsed.data);
    revalidateCatalog(productId, slug);
    if (!outcome.ok) return fromOutcome(outcome);
    logger.info("admin.catalog_product_updated");
    return { ok: true, version: outcome.version };
  } catch (error) {
    return failure(error, "admin.catalog_update_failed");
  }
}

const statusSchema = ref.extend({ status: z.enum(PRODUCT_STATUSES) });

export async function setProductStatusAction(input: unknown): Promise<CatalogActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = statusSchema.safeParse(input);
    if (!parsed.success) throw new AppError("VALIDATION");
    const { userId } = await requirePermission("catalog.write");
    const { productId, version, slug, status } = parsed.data;
    const outcome = await setProductStatus(userId, productId, version, status);
    revalidateCatalog(productId, slug);
    if (!outcome.ok) return fromOutcome(outcome);
    if (outcome.changed) logger.info("admin.catalog_status_changed", { status });
    return { ok: true, version: outcome.version };
  } catch (error) {
    return failure(error, "admin.catalog_status_failed");
  }
}

const variantRef = ref.extend({ variantId: z.uuid().nullable() });

export async function saveVariantAction(input: unknown): Promise<CatalogActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsedRef = variantRef.safeParse(input);
    if (!parsedRef.success) throw new AppError("VALIDATION");
    const parsed = variantSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { userId } = await requirePermission("catalog.write");
    const { productId, version, slug, variantId } = parsedRef.data;
    const outcome = await saveVariant(userId, {
      productId,
      expectedVersion: version,
      variantId,
      ...parsed.data,
    });
    revalidateCatalog(productId, slug);
    if (!outcome.ok) return fromOutcome(outcome);
    logger.info("admin.catalog_variant_saved", { created: variantId === null });
    return { ok: true, version: outcome.version, sku: outcome.sku };
  } catch (error) {
    return failure(error, "admin.catalog_variant_failed");
  }
}

const costRef = z.object({ productId: z.uuid(), variantId: z.uuid() });

export async function setVariantCostAction(input: unknown): Promise<CatalogActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsedRef = costRef.safeParse(input);
    if (!parsedRef.success) throw new AppError("VALIDATION");
    const parsed = costSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    // Deux permissions : le coût est une donnée de marge (margins.view) ET une écriture.
    const { userId, session } = await requirePermission("catalog.write");
    if (!session.permissions.has("margins.view")) throw new AppError("FORBIDDEN");
    const outcome = await setVariantCost(userId, parsedRef.data.variantId, parsed.data.cost);
    revalidatePath(`/admin/catalogue/${parsedRef.data.productId}`);
    if (!outcome.ok) return fromOutcome(outcome);
    logger.info("admin.catalog_cost_set", { known: parsed.data.cost !== null });
    return { ok: true };
  } catch (error) {
    return failure(error, "admin.catalog_cost_failed");
  }
}
