"use server";

import { revalidatePath } from "next/cache";

import { invalidatePublicCatalog } from "@/server/cache/public-cache";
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
import { PhotoError, processProductPhoto } from "./media/process";
import {
  addProductImage,
  type CatalogFailure,
  createProduct,
  deleteProductImage,
  saveBrand,
  saveDevice,
  saveVariant,
  setCompatibility,
  setProductBrand,
  setProductStatus,
  setVariantBarcode,
  setVariantCost,
  updateProduct,
  updateProductImage,
} from "./server/admin-catalog";

/**
 * Actions de la console catalogue (AD-02, D-049). Chaque action : limitation de débit,
 * validation Zod, permission relue en base ; la fonction SQL revérifie permission,
 * version, règles de publication et provenance.
 */

export type CatalogActionResult =
  | {
      ok: true;
      id?: string;
      version?: number;
      isDemo?: boolean;
      sku?: string;
      barcode?: string | null;
    }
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
  invalidatePublicCatalog();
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

// Marques et codes-barres (D-053) -------------------------------------------------------

const brandSchema = z.object({
  brandId: z.uuid().nullable(),
  name: z.string().trim().min(1, "Le nom est obligatoire.").max(80, "80 caractères au plus."),
  isActive: z.boolean(),
});

export async function saveBrandAction(input: unknown): Promise<CatalogActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = brandSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { userId } = await requirePermission("catalog.write");
    const { brandId, name, isActive } = parsed.data;
    const outcome = await saveBrand(userId, brandId, name, isActive);
    if (!outcome.ok) return fromOutcome(outcome);
    revalidatePath("/admin/catalogue/marques");
    // Une marque renommée ou désactivée change l'affichage des fiches qui la citent.
    revalidatePath("/", "layout");
    invalidatePublicCatalog();
    logger.info("admin.catalog_brand_saved", { created: brandId === null, demo: outcome.isDemo });
    return { ok: true, id: outcome.id, isDemo: outcome.isDemo };
  } catch (error) {
    return failure(error, "admin.catalog_brand_failed");
  }
}

const productBrandSchema = ref.extend({ brandId: z.uuid().nullable() });

export async function setProductBrandAction(input: unknown): Promise<CatalogActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = productBrandSchema.safeParse(input);
    if (!parsed.success) throw new AppError("VALIDATION");
    const { userId } = await requirePermission("catalog.write");
    const { productId, version, slug, brandId } = parsed.data;
    const outcome = await setProductBrand(userId, productId, version, brandId);
    revalidateCatalog(productId, slug);
    if (!outcome.ok) return fromOutcome(outcome);
    logger.info("admin.catalog_brand_assigned", { cleared: brandId === null });
    return { ok: true, version: outcome.version };
  } catch (error) {
    return failure(error, "admin.catalog_brand_assign_failed");
  }
}

const barcodeSchema = ref.extend({
  variantId: z.uuid(),
  barcode: z
    .string()
    .trim()
    .max(32)
    .regex(/^[0-9\s-]*$/, "Chiffres uniquement (espaces et tirets acceptés).")
    .nullable(),
  generate: z.boolean(),
});

export async function setVariantBarcodeAction(input: unknown): Promise<CatalogActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsedRef = ref.safeParse(input);
    if (!parsedRef.success) throw new AppError("VALIDATION");
    const parsed = barcodeSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { userId } = await requirePermission("catalog.write");
    const { productId, version, slug, variantId, barcode, generate } = parsed.data;
    const outcome = await setVariantBarcode(userId, {
      productId,
      expectedVersion: version,
      variantId,
      barcode: barcode === "" ? null : barcode,
      generate,
    });
    revalidateCatalog(productId, slug);
    if (!outcome.ok) return fromOutcome(outcome);
    logger.info("admin.catalog_barcode_set", {
      generated: generate,
      cleared: outcome.barcode === null,
    });
    return { ok: true, version: outcome.version, barcode: outcome.barcode };
  } catch (error) {
    return failure(error, "admin.catalog_barcode_failed");
  }
}

const deviceSchema = z.object({
  deviceId: z.uuid().nullable(),
  name: z.string().trim().min(1, "Le nom est obligatoire.").max(120, "120 caractères au plus."),
  family: z.string().trim().max(60, "60 caractères au plus.").nullable(),
});

export async function saveDeviceAction(input: unknown): Promise<CatalogActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = deviceSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { userId } = await requirePermission("catalog.write");
    const { deviceId, name, family } = parsed.data;
    const outcome = await saveDevice(userId, deviceId, name, family === "" ? null : family);
    if (!outcome.ok) return fromOutcome(outcome);
    revalidatePath("/admin/catalogue/appareils");
    // Un modèle renommé change les fiches, le Finder et la recherche par appareil.
    revalidatePath("/", "layout");
    invalidatePublicCatalog();
    logger.info("admin.catalog_device_saved", { created: deviceId === null, demo: outcome.isDemo });
    return { ok: true, id: outcome.id, isDemo: outcome.isDemo };
  } catch (error) {
    return failure(error, "admin.catalog_device_failed");
  }
}

const compatibilitySchema = ref.extend({
  deviceId: z.uuid("Choisissez un modèle d'appareil de la liste."),
  status: z.enum(["confirmed", "incompatible"]).nullable(),
  evidence: z.string().trim().max(300, "300 caractères au plus.").nullable(),
});

export async function setCompatibilityAction(input: unknown): Promise<CatalogActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsedRef = ref.safeParse(input);
    if (!parsedRef.success) throw new AppError("VALIDATION");
    const parsed = compatibilitySchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    if (parsed.data.status !== null && (parsed.data.evidence ?? "").length < 10) {
      return {
        ok: false,
        message: "Vérifiez les champs signalés.",
        fieldErrors: { evidence: "Décrivez la vérification faite (10 caractères au moins)." },
      };
    }
    const { userId } = await requirePermission("catalog.write");
    const { productId, version, slug, deviceId, status, evidence } = parsed.data;
    const outcome = await setCompatibility(userId, {
      productId,
      expectedVersion: version,
      deviceId,
      status,
      evidence: status === null ? null : evidence,
    });
    revalidateCatalog(productId, slug);
    if (!outcome.ok) return fromOutcome(outcome);
    // La recherche par appareil et le Finder lisent les compatibilités.
    revalidatePath("/", "layout");
    invalidatePublicCatalog();
    logger.info("admin.catalog_compatibility_set", { status: status ?? "removed" });
    return { ok: true, version: outcome.version };
  } catch (error) {
    return failure(error, "admin.catalog_compatibility_failed");
  }
}

// Photos (D-055) ------------------------------------------------------------------------

const photoMetaSchema = ref.extend({
  alt: z.string().trim().min(3, "Décrivez la photo (3 caractères au moins).").max(250),
  presentation: z.enum(["packshot", "scene"]),
  rights: z.literal(true, { error: "Confirmez avoir le droit d'utiliser cette photo." }),
});

/** Envoi d'une photo : fichier lu côté serveur, réencodé en WebP sans métadonnées. */
export async function uploadProductImageAction(formData: FormData): Promise<CatalogActionResult> {
  try {
    if (!(await enforceRateLimit("staffUpload")).allowed) throw new AppError("RATE_LIMITED");
    const parsedRef = ref.safeParse({
      productId: formData.get("productId"),
      version: Number(formData.get("version")),
      slug: formData.get("slug"),
    });
    if (!parsedRef.success) throw new AppError("VALIDATION");
    const parsed = photoMetaSchema.safeParse({
      ...parsedRef.data,
      alt: formData.get("alt") ?? "",
      presentation: formData.get("presentation"),
      rights: formData.get("rights") === "on",
    });
    if (!parsed.success) return invalid(parsed.error);
    const file = formData.get("photo");
    if (!(file instanceof File) || file.size === 0) {
      return {
        ok: false,
        message: "Vérifiez les champs signalés.",
        fieldErrors: { photo: "Choisissez une photo." },
      };
    }
    const { userId } = await requirePermission("catalog.write");
    let processed: Awaited<ReturnType<typeof processProductPhoto>>;
    try {
      processed = await processProductPhoto(Buffer.from(await file.arrayBuffer()));
    } catch (error) {
      if (error instanceof PhotoError) {
        return { ok: false, message: error.message, fieldErrors: { photo: error.message } };
      }
      throw error;
    }
    const { productId, version, slug, alt, presentation } = parsed.data;
    const outcome = await addProductImage(userId, {
      productId,
      expectedVersion: version,
      alt,
      presentation,
      rightsConfirmed: true,
      ...processed,
    });
    revalidateCatalog(productId, slug);
    if (!outcome.ok) return fromOutcome(outcome);
    // Journal : tailles seulement, jamais le nom du fichier ni le texte.
    logger.info("admin.catalog_image_added", {
      bytes: processed.main.bytes.length,
      demo: outcome.isDemo,
    });
    return { ok: true, id: outcome.id, version: outcome.version, isDemo: outcome.isDemo };
  } catch (error) {
    return failure(error, "admin.catalog_image_failed");
  }
}

const imageUpdateSchema = ref.extend({
  imageId: z.uuid(),
  alt: z.string().trim().min(3, "Décrivez la photo (3 caractères au moins).").max(250).nullable(),
  move: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
});

export async function updateProductImageAction(input: unknown): Promise<CatalogActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsedRef = ref.safeParse(input);
    if (!parsedRef.success) throw new AppError("VALIDATION");
    const parsed = imageUpdateSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { userId } = await requirePermission("catalog.write");
    const { productId, version, slug, imageId, alt, move } = parsed.data;
    const outcome = await updateProductImage(userId, {
      productId,
      expectedVersion: version,
      imageId,
      alt,
      move,
    });
    revalidateCatalog(productId, slug);
    if (!outcome.ok) return fromOutcome(outcome);
    logger.info("admin.catalog_image_updated", { moved: move !== 0, alt: alt !== null });
    return { ok: true, version: outcome.version };
  } catch (error) {
    return failure(error, "admin.catalog_image_update_failed");
  }
}

const imageDeleteSchema = ref.extend({ imageId: z.uuid() });

export async function deleteProductImageAction(input: unknown): Promise<CatalogActionResult> {
  try {
    if (!(await enforceRateLimit("staffAction")).allowed) throw new AppError("RATE_LIMITED");
    const parsed = imageDeleteSchema.safeParse(input);
    if (!parsed.success) throw new AppError("VALIDATION");
    const { userId } = await requirePermission("catalog.write");
    const { productId, version, slug, imageId } = parsed.data;
    const outcome = await deleteProductImage(userId, productId, version, imageId);
    revalidateCatalog(productId, slug);
    if (!outcome.ok) return fromOutcome(outcome);
    logger.info("admin.catalog_image_deleted", {});
    return { ok: true, version: outcome.version };
  } catch (error) {
    return failure(error, "admin.catalog_image_delete_failed");
  }
}
