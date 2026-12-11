import "server-only";

import { asUser, withActor, type Tx } from "@/server/db/client";

import type { CatalogFilter, ProductInfo, ProductStatus } from "../admin-rules";

/**
 * Catalogue côté équipe (AD-02, D-049). Lecture sous l'identité de l'agent (`catalog.read`,
 * RLS : brouillons et archivés visibles, coûts seulement avec `margins.view`). Écriture
 * UNIQUEMENT par les fonctions `public.catalog_*` : permission, verrou de version, règles
 * de publication, provenance et caractère fictif sont décidés en base.
 */

export const CATALOG_ADMIN_PAGE_SIZE = 25;

export interface AdminProductRow {
  id: string;
  slug: string;
  name: string;
  status: ProductStatus;
  categoryName: string | null;
  universeName: string | null;
  activeVariants: number;
  priceMin: number | null;
  priceMax: number | null;
  imageCount: number;
  isDemo: boolean;
  observed: boolean;
  edited: boolean;
  updatedAt: Date;
}

export function filterCondition(tx: Tx, filter: CatalogFilter) {
  switch (filter) {
    case "publies":
      return tx`p.status = 'active'`;
    case "brouillons":
      return tx`p.status = 'draft'`;
    case "archives":
      return tx`p.status = 'archived'`;
    default:
      return tx`p.status <> 'archived'`;
  }
}

export async function listAdminProducts(
  userId: string,
  query: { filter: CatalogFilter; categoryId: string | null; q: string | null; page: number },
): Promise<{ rows: AdminProductRow[]; total: number; counts: Record<CatalogFilter, number> }> {
  const offset = (Math.max(1, query.page) - 1) * CATALOG_ADMIN_PAGE_SIZE;
  const term = query.q?.trim().slice(0, 80) ?? "";
  const like = `%${term.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  return withActor(asUser(userId), async (tx) => {
    const rows = await tx<
      {
        id: string;
        slug: string;
        name: string;
        status: ProductStatus;
        category_name: string | null;
        universe_name: string | null;
        active_variants: number;
        price_min: number | null;
        price_max: number | null;
        image_count: number;
        is_demo: boolean;
        observed: boolean;
        edited: boolean;
        updated_at: Date;
        full_count: number;
      }[]
    >`
      select p.id, p.slug, p.name, p.status::text as status, c.name as category_name,
             u.name as universe_name,
             (select count(*)::int from public.product_variants v
               where v.product_id = p.id and v.status = 'active') as active_variants,
             (select min(v.price_xof)::bigint from public.product_variants v
               where v.product_id = p.id and v.status = 'active') as price_min,
             (select max(v.price_xof)::bigint from public.product_variants v
               where v.product_id = p.id and v.status = 'active') as price_max,
             (select count(*)::int from public.product_images i where i.product_id = p.id) as image_count,
             p.is_demo,
             exists (select 1 from public.product_sources s where s.product_id = p.id) as observed,
             cardinality(p.staff_edited_fields) > 0 as edited,
             p.updated_at,
             count(*) over ()::int as full_count
      from public.products p
      left join public.categories c on c.id = p.category_id
      left join public.categories u on u.id = c.parent_id
      where ${filterCondition(tx, query.filter)}
        and (${query.categoryId}::uuid is null or p.category_id = ${query.categoryId}::uuid)
        and (${term === ""} or p.name ilike ${like} or p.slug ilike ${like}
             or exists (select 1 from public.product_variants v
                        where v.product_id = p.id and v.sku ilike ${like}))
      order by p.updated_at desc, p.name
      limit ${CATALOG_ADMIN_PAGE_SIZE} offset ${offset}`;
    const [counts] = await tx<
      { tous: number; publies: number; brouillons: number; archives: number }[]
    >`
      select count(*) filter (where status <> 'archived')::int as tous,
             count(*) filter (where status = 'active')::int as publies,
             count(*) filter (where status = 'draft')::int as brouillons,
             count(*) filter (where status = 'archived')::int as archives
      from public.products`;
    return {
      total: rows[0]?.full_count ?? 0,
      counts: counts ?? { tous: 0, publies: 0, brouillons: 0, archives: 0 },
      rows: rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        name: r.name,
        status: r.status,
        categoryName: r.category_name,
        universeName: r.universe_name,
        activeVariants: r.active_variants,
        priceMin: r.price_min === null ? null : Number(r.price_min),
        priceMax: r.price_max === null ? null : Number(r.price_max),
        imageCount: r.image_count,
        isDemo: r.is_demo,
        observed: r.observed,
        edited: r.edited,
        updatedAt: r.updated_at,
      })),
    };
  });
}

export interface CategoryOption {
  id: string;
  name: string;
  universe: string | null;
}

/** Catégories terminales actives (la base refuse un univers de premier niveau). */
export async function listCategoryOptions(userId: string): Promise<CategoryOption[]> {
  return withActor(asUser(userId), async (tx) => {
    const rows = await tx<{ id: string; name: string; universe: string | null }[]>`
      select c.id, c.name, u.name as universe
      from public.categories c
      left join public.categories u on u.id = c.parent_id
      where c.is_active
        and not exists (select 1 from public.categories k where k.parent_id = c.id)
      order by u.position nulls first, u.name, c.position, c.name`;
    return rows;
  });
}

export interface AdminVariant {
  id: string;
  sku: string;
  name: string;
  options: Record<string, string>;
  price: number;
  compareAt: number | null;
  status: "active" | "archived";
  isDefault: boolean;
  /** undefined : coût non visible pour ce rôle ; null : coût inconnu. */
  cost: number | null | undefined;
  costIsDemo: boolean;
  barcode: string | null;
}

export interface AdminProduct {
  id: string;
  slug: string;
  name: string;
  status: ProductStatus;
  version: number;
  categoryId: string | null;
  categoryName: string | null;
  brandId: string | null;
  brandName: string | null;
  brandIsDemo: boolean;
  shortDescription: string | null;
  description: string | null;
  warrantyMonths: number | null;
  isDemo: boolean;
  publishedAt: Date | null;
  archivedAt: Date | null;
  updatedAt: Date;
  imageCount: number;
  editedFields: string[];
  source: { url: string; observedAt: Date } | null;
  variants: AdminVariant[];
}

export async function getAdminProduct(
  userId: string,
  productId: string,
  canSeeCosts: boolean,
): Promise<AdminProduct | null> {
  return withActor(asUser(userId), async (tx) => {
    const [p] = await tx<
      {
        id: string;
        slug: string;
        name: string;
        status: ProductStatus;
        version: number;
        category_id: string | null;
        category_name: string | null;
        brand_id: string | null;
        brand_name: string | null;
        brand_is_demo: boolean | null;
        short_description: string | null;
        description: string | null;
        warranty_months: number | null;
        is_demo: boolean;
        published_at: Date | null;
        archived_at: Date | null;
        updated_at: Date;
        image_count: number;
        staff_edited_fields: string[];
        source_url: string | null;
        observed_at: Date | null;
      }[]
    >`
      select p.id, p.slug, p.name, p.status::text as status, p.version, p.category_id,
             c.name as category_name, p.brand_id, b.name as brand_name, b.is_demo as brand_is_demo,
             p.short_description, p.description, p.warranty_months,
             p.is_demo, p.published_at, p.archived_at, p.updated_at, p.staff_edited_fields,
             (select count(*)::int from public.product_images i where i.product_id = p.id) as image_count,
             s.source_url, s.observed_at
      from public.products p
      left join public.categories c on c.id = p.category_id
      left join public.brands b on b.id = p.brand_id
      left join public.product_sources s on s.product_id = p.id
      where p.id = ${productId}::uuid`;
    if (!p) return null;
    const variants = await tx<
      {
        id: string;
        sku: string;
        name: string;
        options: Record<string, string>;
        price_xof: number;
        compare_at_price_xof: number | null;
        status: "active" | "archived";
        is_default: boolean;
        cost: number | null;
        cost_is_demo: boolean | null;
        barcode: string | null;
      }[]
    >`
      select v.id, v.sku, v.name, v.options, v.price_xof, v.compare_at_price_xof,
             v.status::text as status, v.is_default,
             vc.cost_price_xof as cost, vc.is_demo as cost_is_demo, v.barcode
      from public.product_variants v
      left join public.variant_costs vc on vc.variant_id = v.id
      where v.product_id = ${productId}::uuid
      order by v.status = 'archived', v.position, v.sku`;
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      status: p.status,
      version: p.version,
      categoryId: p.category_id,
      categoryName: p.category_name,
      brandId: p.brand_id,
      brandName: p.brand_name,
      brandIsDemo: p.brand_is_demo ?? false,
      shortDescription: p.short_description,
      description: p.description,
      warrantyMonths: p.warranty_months,
      isDemo: p.is_demo,
      publishedAt: p.published_at,
      archivedAt: p.archived_at,
      updatedAt: p.updated_at,
      imageCount: p.image_count,
      editedFields: p.staff_edited_fields,
      source:
        p.source_url && p.observed_at ? { url: p.source_url, observedAt: p.observed_at } : null,
      variants: variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        name: v.name,
        options: v.options,
        price: Number(v.price_xof),
        compareAt: v.compare_at_price_xof === null ? null : Number(v.compare_at_price_xof),
        status: v.status,
        isDefault: v.is_default,
        // RLS masque les coûts sans margins.view : ne jamais présenter cela comme « inconnu ».
        cost: canSeeCosts ? (v.cost === null ? null : Number(v.cost)) : undefined,
        costIsDemo: v.cost_is_demo ?? false,
        barcode: v.barcode,
      })),
    };
  });
}

// ---------------------------------------------------------------------------------------
// Écritures
// ---------------------------------------------------------------------------------------

export type CatalogFailure = { ok: false; message: string; field?: string; conflict?: boolean };
export type CatalogOutcome<T> = ({ ok: true } & T) | CatalogFailure;

const HINTS: Record<string, { message: string; field?: string; conflict?: boolean }> = {
  version_conflict: {
    message:
      "Ce produit a été modifié entre-temps par quelqu'un d'autre. La page a été actualisée : vérifiez puis recommencez.",
    conflict: true,
  },
  name_required: { message: "Le nom est obligatoire.", field: "name" },
  invalid_price: { message: "Prix invalide : montant entier en F CFA.", field: "price" },
  invalid_compare_price: {
    message: "Le prix barré doit être réel et supérieur au prix (pas de fausse promotion).",
    field: "compareAt",
  },
  sku_taken: { message: "Ce SKU est invalide ou déjà utilisé.", field: "sku" },
  invalid_category: { message: "Choisissez une catégorie de la liste.", field: "categoryId" },
  category_required: {
    message: "Un produit publié doit avoir une catégorie.",
    field: "categoryId",
  },
  variant_required: { message: "Ajoutez au moins une variante active avant de publier." },
  last_variant: {
    message:
      "Un produit publié garde au moins une variante active : retirez-le de la vente d'abord.",
  },
  archived: { message: "Produit archivé : remettez-le en brouillon pour le modifier." },
  too_long: { message: "Un texte dépasse la longueur autorisée." },
  invalid_cost: { message: "Coût invalide.", field: "cost" },
  invalid_barcode: {
    message: "Code-barres invalide : 8, 12, 13 ou 14 chiffres avec une clé de contrôle exacte.",
    field: "barcode",
  },
  barcode_taken: {
    message: "Ce code-barres est déjà utilisé par une autre variante.",
    field: "barcode",
  },
  brand_exists: { message: "Une marque porte déjà ce nom.", field: "name" },
  invalid_brand: { message: "Choisissez une marque active de la liste.", field: "brandId" },
  device_exists: { message: "Un modèle d'appareil porte déjà ce nom.", field: "name" },
  source_device: {
    message: "Modèle relevé sur le site officiel : il garde son nom en démonstration.",
    field: "name",
  },
  invalid_device: { message: "Choisissez un modèle d'appareil de la liste.", field: "deviceId" },
  invalid_compat_status: {
    message: "Choisissez « compatible » ou « non compatible ».",
    field: "status",
  },
  evidence_required: {
    message: "Décrivez la vérification faite (10 caractères au moins).",
    field: "evidence",
  },
  rights_required: {
    message: "Confirmez avoir le droit d'utiliser cette photo.",
    field: "rights",
  },
  alt_required: {
    message: "Décrivez la photo (3 caractères au moins) pour les personnes qui ne la voient pas.",
    field: "alt",
  },
  invalid_presentation: { message: "Choisissez un type de photo.", field: "presentation" },
  too_many_images: { message: "12 photos au plus par produit." },
  image_edge: { message: "Cette photo est déjà en bout de liste." },
  source_image: {
    message:
      "Photo relevée sur le site officiel : ni modifiable, ni déplaçable, ni supprimable en démonstration.",
  },
  last_image: {
    message: "Un produit en vente garde au moins une photo : retirez-le de la vente d'abord.",
  },
  source_compat: {
    message:
      "Déclaration relevée sur le site officiel : elle ne peut être ni modifiée ni retirée en démonstration.",
  },
};

function mapError(error: unknown): CatalogFailure {
  const { code, hint } =
    typeof error === "object" && error !== null ? (error as { code?: string; hint?: string }) : {};
  if (code === "42501")
    return { ok: false, message: "Votre rôle ne permet pas cette modification." };
  if (code === "P0002") return { ok: false, message: "Élément introuvable." };
  const known = hint ? HINTS[hint] : undefined;
  if (known) return { ok: false, ...known };
  throw error;
}

function infoPayload(info: ProductInfo) {
  return {
    name: info.name,
    category_id: info.categoryId ?? "",
    short_description: info.shortDescription ?? "",
    description: info.description ?? "",
    warranty_months: info.warrantyMonths === null ? "" : String(info.warrantyMonths),
  };
}

export async function createProduct(
  userId: string,
  input: ProductInfo & { variantName: string | null; price: number; sku: string | null },
): Promise<CatalogOutcome<{ id: string; isDemo: boolean }>> {
  try {
    const [row] = await withActor(
      asUser(userId),
      (tx) =>
        tx<{ r: { id: string; is_demo: boolean } }[]>`
        select public.catalog_product_create(${tx.json({
          ...infoPayload(input),
          variant_name: input.variantName ?? "",
          price_xof: input.price,
          sku: input.sku ?? "",
        })}) as r`,
    );
    if (!row) throw new Error("catalog_product_create sans résultat");
    return { ok: true, id: row.r.id, isDemo: row.r.is_demo };
  } catch (error) {
    return mapError(error);
  }
}

export async function updateProduct(
  userId: string,
  productId: string,
  expectedVersion: number,
  info: ProductInfo,
): Promise<CatalogOutcome<{ version: number }>> {
  try {
    const [row] = await withActor(
      asUser(userId),
      (tx) =>
        tx<{ r: { version: number } }[]>`
        select public.catalog_product_update(${productId}::uuid, ${expectedVersion}::int,
                                             ${tx.json(infoPayload(info))}) as r`,
    );
    return { ok: true, version: row?.r.version ?? expectedVersion };
  } catch (error) {
    return mapError(error);
  }
}

export async function setProductStatus(
  userId: string,
  productId: string,
  expectedVersion: number,
  status: ProductStatus,
): Promise<CatalogOutcome<{ version: number; changed: boolean }>> {
  try {
    const [row] = await withActor(
      asUser(userId),
      (tx) =>
        tx<{ r: { version: number; changed: boolean } }[]>`
        select public.catalog_product_set_status(${productId}::uuid, ${expectedVersion}::int,
                                                 ${status}::public.publication_status) as r`,
    );
    return {
      ok: true,
      version: row?.r.version ?? expectedVersion,
      changed: row?.r.changed ?? false,
    };
  } catch (error) {
    return mapError(error);
  }
}

export async function saveVariant(
  userId: string,
  input: {
    productId: string;
    expectedVersion: number;
    variantId: string | null;
    name: string | null;
    price: number;
    compareAt: number | null;
    sku: string | null;
    status: "active" | "archived";
  },
): Promise<CatalogOutcome<{ sku: string; version: number }>> {
  try {
    const [row] = await withActor(
      asUser(userId),
      (tx) =>
        tx<{ r: { sku: string; version: number } }[]>`
        select public.catalog_variant_save(${input.productId}::uuid, ${input.expectedVersion}::int,
          ${input.variantId}::uuid,
          ${tx.json({
            name: input.name ?? "",
            price_xof: input.price,
            compare_at_price_xof: input.compareAt,
            sku: input.sku ?? "",
            status: input.status,
          })}) as r`,
    );
    if (!row) throw new Error("catalog_variant_save sans résultat");
    return { ok: true, sku: row.r.sku, version: row.r.version };
  } catch (error) {
    return mapError(error);
  }
}

export async function setVariantCost(
  userId: string,
  variantId: string,
  cost: number | null,
): Promise<CatalogOutcome<{ cost: number | null }>> {
  try {
    await withActor(
      asUser(userId),
      (tx) => tx`select public.catalog_variant_set_cost(${variantId}::uuid, ${cost}::bigint)`,
    );
    return { ok: true, cost };
  } catch (error) {
    return mapError(error);
  }
}

// ---------------------------------------------------------------------------------------
// Marques et codes-barres (D-053)
// ---------------------------------------------------------------------------------------

export interface BrandRow {
  id: string;
  slug: string;
  name: string;
  isActive: boolean;
  isDemo: boolean;
  productCount: number;
}

export async function listBrands(userId: string): Promise<BrandRow[]> {
  return withActor(asUser(userId), async (tx) => {
    const rows = await tx<
      {
        id: string;
        slug: string;
        name: string;
        is_active: boolean;
        is_demo: boolean;
        product_count: number;
      }[]
    >`
      select b.id, b.slug::text as slug, b.name, b.is_active, b.is_demo,
             (select count(*)::int from public.products p where p.brand_id = b.id) as product_count
      from public.brands b
      order by b.is_active desc, private.normalize_search(b.name)`;
    return rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      isActive: r.is_active,
      isDemo: r.is_demo,
      productCount: r.product_count,
    }));
  });
}

export async function saveBrand(
  userId: string,
  brandId: string | null,
  name: string,
  isActive: boolean,
): Promise<CatalogOutcome<{ id: string; isDemo: boolean }>> {
  try {
    const [row] = await withActor(
      asUser(userId),
      (tx) => tx<{ r: { id: string; is_demo: boolean } }[]>`
        select public.catalog_brand_save(${brandId}::uuid, ${name}, ${isActive}) as r`,
    );
    if (!row) throw new Error("marque non enregistrée");
    return { ok: true, id: row.r.id, isDemo: row.r.is_demo };
  } catch (error) {
    return mapError(error);
  }
}

export async function setProductBrand(
  userId: string,
  productId: string,
  expectedVersion: number,
  brandId: string | null,
): Promise<CatalogOutcome<{ version: number }>> {
  try {
    const [row] = await withActor(
      asUser(userId),
      (tx) => tx<{ r: { version: number } }[]>`
        select public.catalog_product_set_brand(${productId}::uuid, ${expectedVersion}, ${brandId}::uuid) as r`,
    );
    if (!row) throw new Error("marque non associée");
    return { ok: true, version: row.r.version };
  } catch (error) {
    return mapError(error);
  }
}

export async function setVariantBarcode(
  userId: string,
  input: {
    productId: string;
    expectedVersion: number;
    variantId: string;
    barcode: string | null;
    generate: boolean;
  },
): Promise<CatalogOutcome<{ version: number; barcode: string | null }>> {
  try {
    const [row] = await withActor(
      asUser(userId),
      (tx) => tx<{ r: { version: number; barcode: string | null } }[]>`
        select public.catalog_variant_set_barcode(${input.productId}::uuid, ${input.expectedVersion},
          ${input.variantId}::uuid, ${input.barcode}, ${input.generate}) as r`,
    );
    if (!row) throw new Error("code-barres non enregistré");
    return { ok: true, version: row.r.version, barcode: row.r.barcode };
  } catch (error) {
    return mapError(error);
  }
}

// ---------------------------------------------------------------------------------------
// Compatibilité appareils (D-054)
// ---------------------------------------------------------------------------------------

export interface DeviceRow {
  id: string;
  slug: string;
  name: string;
  family: string | null;
  isDemo: boolean;
  productCount: number;
}

export async function listDevices(userId: string): Promise<DeviceRow[]> {
  return withActor(asUser(userId), async (tx) => {
    const rows = await tx<
      {
        id: string;
        slug: string;
        name: string;
        family: string | null;
        is_demo: boolean;
        product_count: number;
      }[]
    >`
      select d.id, d.slug::text as slug, d.name, d.family, d.is_demo,
             (select count(*)::int from public.product_compatibility pc
               where pc.device_model_id = d.id) as product_count
      from public.device_models d
      order by d.family nulls last, private.normalize_search(d.name)`;
    return rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      family: r.family,
      isDemo: r.is_demo,
      productCount: r.product_count,
    }));
  });
}

export async function saveDevice(
  userId: string,
  deviceId: string | null,
  name: string,
  family: string | null,
): Promise<CatalogOutcome<{ id: string; isDemo: boolean }>> {
  try {
    const [row] = await withActor(
      asUser(userId),
      (tx) => tx<{ r: { id: string; is_demo: boolean } }[]>`
        select public.catalog_device_save(${deviceId}::uuid, ${name}, ${family}) as r`,
    );
    if (!row) throw new Error("modèle non enregistré");
    return { ok: true, id: row.r.id, isDemo: row.r.is_demo };
  } catch (error) {
    return mapError(error);
  }
}

export interface CompatibilityRow {
  deviceId: string;
  device: string;
  status: "confirmed" | "incompatible" | "unknown";
  basis: "vendor_listing" | "staff_verified";
  evidence: string;
  isDemo: boolean;
  updatedAt: Date;
}

export async function listProductCompatibility(
  userId: string,
  productId: string,
): Promise<CompatibilityRow[]> {
  return withActor(asUser(userId), async (tx) => {
    const rows = await tx<
      {
        device_id: string;
        device: string;
        status: string;
        basis: string;
        evidence: string;
        is_demo: boolean;
        updated_at: Date;
      }[]
    >`
      select pc.device_model_id as device_id, d.name as device, pc.status, pc.basis, pc.evidence,
             pc.is_demo, pc.updated_at
      from public.product_compatibility pc
      join public.device_models d on d.id = pc.device_model_id
      where pc.product_id = ${productId}
      order by d.family nulls last, private.normalize_search(d.name)`;
    return rows.map((r) => ({
      deviceId: r.device_id,
      device: r.device,
      status: r.status as CompatibilityRow["status"],
      basis: r.basis as CompatibilityRow["basis"],
      evidence: r.evidence,
      isDemo: r.is_demo,
      updatedAt: r.updated_at,
    }));
  });
}

/** `status` null : retirer la ligne (retour à « inconnu »). */
export async function setCompatibility(
  userId: string,
  input: {
    productId: string;
    expectedVersion: number;
    deviceId: string;
    status: "confirmed" | "incompatible" | null;
    evidence: string | null;
  },
): Promise<CatalogOutcome<{ version: number }>> {
  try {
    const [row] = await withActor(
      asUser(userId),
      (tx) => tx<{ r: { version: number } }[]>`
        select public.catalog_compatibility_set(${input.productId}::uuid, ${input.expectedVersion},
          ${input.deviceId}::uuid, ${input.status}, ${input.evidence}) as r`,
    );
    if (!row) throw new Error("compatibilité non enregistrée");
    return { ok: true, version: row.r.version };
  } catch (error) {
    return mapError(error);
  }
}

/** Vrai tant que `catalog.real_edits_enabled` est faux : modifications fictives (démonstration). */
export async function catalogEditsAreDemo(userId: string): Promise<boolean> {
  const [row] = await withActor(
    asUser(userId),
    (tx) => tx<{ demo: boolean }[]>`select public.catalog_edits_are_demo() as demo`,
  );
  return row?.demo ?? true;
}

// ---------------------------------------------------------------------------------------
// Photos produits (D-055)
// ---------------------------------------------------------------------------------------

export interface AdminImage {
  id: string;
  src: string;
  thumbSrc: string;
  alt: string;
  width: number;
  height: number;
  presentation: "packshot" | "scene";
  isDemo: boolean;
}

/** Chemin public d'une photo : envoyée par l'équipe (`media/…`) ou relevée (`/images/…`). */
export const mediaSrc = (storagePath: string) =>
  storagePath.startsWith("media/") ? `/${storagePath}` : `/images/${storagePath}`;

export async function listProductImages(userId: string, productId: string): Promise<AdminImage[]> {
  return withActor(asUser(userId), async (tx) => {
    const rows = await tx<
      {
        id: string;
        storage_path: string;
        thumb_path: string | null;
        alt_text: string;
        width: number;
        height: number;
        presentation: string;
        is_demo: boolean;
      }[]
    >`
      select id, storage_path, thumb_path, alt_text, width, height, presentation, is_demo
      from public.product_images where product_id = ${productId}
      order by position`;
    return rows.map((r) => ({
      id: r.id,
      src: mediaSrc(r.storage_path),
      thumbSrc: mediaSrc(r.thumb_path ?? r.storage_path),
      alt: r.alt_text,
      width: r.width,
      height: r.height,
      presentation: r.presentation === "scene" ? "scene" : "packshot",
      isDemo: r.is_demo,
    }));
  });
}

export async function addProductImage(
  userId: string,
  input: {
    productId: string;
    expectedVersion: number;
    alt: string;
    presentation: "packshot" | "scene";
    rightsConfirmed: boolean;
    main: { bytes: Buffer; width: number; height: number; sha256: string };
    thumb: { bytes: Buffer; width: number; height: number; sha256: string };
  },
): Promise<CatalogOutcome<{ id: string; version: number; isDemo: boolean }>> {
  try {
    const { main, thumb } = input;
    const [row] = await withActor(
      asUser(userId),
      (tx) => tx<{ r: { id: string; version: number; is_demo: boolean } }[]>`
        select public.catalog_image_add(${input.productId}::uuid, ${input.expectedVersion},
          ${input.alt}, ${input.presentation}, ${input.rightsConfirmed},
          ${main.bytes}, ${main.width}, ${main.height}, ${main.sha256},
          ${thumb.bytes}, ${thumb.width}, ${thumb.height}, ${thumb.sha256}) as r`,
    );
    if (!row) throw new Error("photo non enregistrée");
    return { ok: true, id: row.r.id, version: row.r.version, isDemo: row.r.is_demo };
  } catch (error) {
    return mapError(error);
  }
}

export async function updateProductImage(
  userId: string,
  input: {
    productId: string;
    expectedVersion: number;
    imageId: string;
    alt: string | null;
    move: -1 | 0 | 1;
  },
): Promise<CatalogOutcome<{ version: number }>> {
  try {
    const [row] = await withActor(
      asUser(userId),
      (tx) => tx<{ r: { version: number } }[]>`
        select public.catalog_image_update(${input.productId}::uuid, ${input.expectedVersion},
          ${input.imageId}::uuid, ${input.alt}, ${input.move}) as r`,
    );
    if (!row) throw new Error("photo non modifiée");
    return { ok: true, version: row.r.version };
  } catch (error) {
    return mapError(error);
  }
}

export async function deleteProductImage(
  userId: string,
  productId: string,
  expectedVersion: number,
  imageId: string,
): Promise<CatalogOutcome<{ version: number }>> {
  try {
    const [row] = await withActor(
      asUser(userId),
      (tx) => tx<{ r: { version: number } }[]>`
        select public.catalog_image_delete(${productId}::uuid, ${expectedVersion}, ${imageId}::uuid) as r`,
    );
    if (!row) throw new Error("photo non supprimée");
    return { ok: true, version: row.r.version };
  } catch (error) {
    return mapError(error);
  }
}
