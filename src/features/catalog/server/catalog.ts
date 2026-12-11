import "server-only";

import { cache } from "react";

import { publicCache, reviveDate } from "@/server/cache/public-cache";

import { toXof, type Xof } from "@/lib/commerce/money";
import { asService, asVisitor, withActor, type Tx } from "@/server/db/client";

import {
  CATALOG_PAGE_SIZE,
  type Availability,
  type CatalogQuery,
  type CategoryNode,
  type CollectionSummary,
  type ProductCard,
  type ProductDetail,
  type ProductImage,
  type ProductListing,
} from "../types";

/**
 * Lecture du catalogue PUBLIC. Toutes les requêtes s'exécutent sous le rôle `anon` :
 * seuls les produits publiés sont visibles (RLS), quelle que soit la requête.
 */

/** Borne de sécurité du nombre de résultats triés en mémoire. */
const MAX_MATCHES = 2000;

/** Photos relevées : fichiers statiques ; photos téléversées par l'équipe : route `/media` (D-055). */
const imageSrc = (storagePath: string) =>
  storagePath.startsWith("media/") ? `/${storagePath}` : `/images/${storagePath}`;

export type ImageRow = {
  storage_path: string;
  alt_text: string;
  width: number;
  height: number;
  presentation?: string;
  is_demo?: boolean;
};
export const toImage = (row: ImageRow): ProductImage => ({
  presentation: row.presentation === "scene" ? "scene" : "packshot",
  src: imageSrc(row.storage_path),
  alt: row.alt_text,
  width: row.width,
  height: row.height,
  ...(row.is_demo ? { isDemo: true } : {}),
});

type CardRow = {
  id: string;
  slug: string;
  name: string;
  category_name: string | null;
  category_slug: string | null;
  universe_slug: string | null;
  price_min: number;
  price_max: number;
  variant_count: number;
  default_variant_id: string;
  image: ImageRow | null;
  published_at: Date;
  is_demo: boolean;
};

export async function availabilityFor(tx: Tx, variantIds: string[]) {
  const map = new Map<string, Availability>();
  if (variantIds.length === 0) return map;
  const rows = await tx<{ variant_id: string; availability: string; is_simulated: boolean }[]>`
    select variant_id, availability, is_simulated
    from public.get_storefront_availability(${variantIds}::uuid[])`;
  for (const r of rows) {
    map.set(r.variant_id, {
      state: r.availability as Availability["state"],
      simulated: r.is_simulated,
    });
  }
  return map;
}

function toCard(row: CardRow, availability: Map<string, Availability>): ProductCard {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    categoryName: row.category_name,
    categorySlug: row.category_slug,
    universeSlug: row.universe_slug,
    priceMin: toXof(row.price_min),
    priceMax: toXof(row.price_max),
    variantCount: row.variant_count,
    defaultVariantId: row.default_variant_id,
    image: row.image ? toImage(row.image) : null,
    availability: availability.get(row.default_variant_id) ?? {
      state: "unknown",
      simulated: false,
    },
    isDemo: row.is_demo,
  };
}

const CARD_COLUMNS = (tx: Tx) => tx`
  p.id, p.slug, p.name, p.published_at, p.is_demo,
  c.name as category_name, c.slug as category_slug, u.slug as universe_slug,
  pv.price_min, pv.price_max, pv.variant_count, pv.default_variant_id,
  (select to_jsonb(i) from (
     select storage_path, alt_text, width, height, presentation from public.product_images
     where product_id = p.id order by variant_id nulls first, position limit 1) i) as image`;

const CARD_JOINS = (tx: Tx) => tx`
  left join public.categories c on c.id = p.category_id
  left join public.categories u on u.id = c.parent_id
  join lateral (
    select min(v.price_xof) as price_min, max(v.price_xof) as price_max,
           count(*)::integer as variant_count,
           (array_agg(v.id order by v.is_default desc, v.position))[1] as default_variant_id
    from public.product_variants v
    where v.product_id = p.id and v.status = 'active'
  ) pv on pv.variant_count > 0`;

async function listProductsUncached(query: CatalogQuery): Promise<ProductListing> {
  const page = Math.max(1, query.page ?? 1);
  const offset = (page - 1) * CATALOG_PAGE_SIZE;
  const term = query.q?.trim() ?? "";
  const scope = query.category ?? query.universe ?? null;

  return withActor(asVisitor, async (tx) => {
    // La recherche (FTS + trigram + synonymes) fournit l'ensemble filtré et la pertinence.
    // La fonction plafonne chaque appel à 100 lignes : on parcourt toutes les pages.
    const ids: string[] = [];
    for (let from = 0; from < MAX_MATCHES; from += 100) {
      const batch = await tx<{ product_id: string; total_count: number }[]>`
        select product_id, total_count from public.search_products(
          ${term}, ${scope}, ${query.minPrice ?? null}, ${query.maxPrice ?? null}, 100, ${from})`;
      ids.push(...batch.map((m) => m.product_id));
      if (batch.length < 100 || ids.length >= (batch[0]?.total_count ?? 0)) break;
    }
    if (ids.length === 0) {
      return { items: [], total: 0, page, pageCount: 0 };
    }

    const sort = query.sort ?? (term ? "pertinence" : "selection");
    const order =
      sort === "prix-croissant"
        ? tx`pv.price_min asc, p.name`
        : sort === "prix-decroissant"
          ? tx`pv.price_max desc, p.name`
          : sort === "nouveautes"
            ? tx`p.published_at desc, p.name`
            : sort === "nom"
              ? tx`p.name`
              : tx`array_position(${ids}::uuid[], p.id)`;

    const rows = await tx<CardRow[]>`
      select ${CARD_COLUMNS(tx)}
      from public.products p ${CARD_JOINS(tx)}
      where p.id = any(${ids}::uuid[])
      order by ${order}
      limit ${CATALOG_PAGE_SIZE} offset ${offset}`;
    const total = ids.length;
    const availability = await availabilityFor(
      tx,
      rows.map((r) => r.default_variant_id),
    );
    return {
      items: rows.map((r) => toCard(r, availability)),
      total,
      page,
      pageCount: Math.ceil(total / CATALOG_PAGE_SIZE),
    };
  });
}

/** Arborescence univers → catégories, avec le nombre réel de produits publiés. */
const getCategoryTreeUncached = async (): Promise<CategoryNode[]> =>
  withActor(asVisitor, async (tx) => {
    const rows = await tx<
      {
        id: string;
        parent_id: string | null;
        slug: string;
        name: string;
        is_universe: boolean;
        product_count: number;
      }[]
    >`
      select c.id, c.parent_id, c.slug, c.name, c.is_universe,
             (select count(*)::integer from public.products p
              left join public.categories pc on pc.id = p.category_id
              where p.category_id = c.id or pc.parent_id = c.id) as product_count
      from public.categories c
      where c.is_active and (c.is_universe or c.parent_id is not null)
      order by c.position, c.name`;
    const universes = rows.filter((r) => r.is_universe && r.parent_id === null);
    return universes
      .map((u) => ({
        slug: u.slug,
        name: u.name,
        productCount: u.product_count,
        children: rows
          .filter((c) => c.parent_id === u.id && c.product_count > 0)
          .map((c) => ({
            slug: c.slug,
            name: c.name,
            productCount: c.product_count,
            children: [],
          })),
      }))
      .filter((u) => u.productCount > 0);
  });

const getProductBySlugUncached = async (slug: string): Promise<ProductDetail | null> =>
  withActor(asVisitor, async (tx) => {
    const [row] = await tx<
      (CardRow & {
        description: string | null;
        warranty_months: number | null;
        staff_edited_fields: string[];
        brand_name: string | null;
        brand_is_demo: boolean | null;
      })[]
    >`
        select ${CARD_COLUMNS(tx)}, p.description, p.warranty_months, p.staff_edited_fields,
               (select b.name from public.brands b where b.id = p.brand_id and b.is_active) as brand_name,
               (select b.is_demo from public.brands b where b.id = p.brand_id and b.is_active) as brand_is_demo
        from public.products p ${CARD_JOINS(tx)}
        where p.slug = ${slug}`;
    if (!row) return null;

    const variants = await tx<
      {
        id: string;
        sku: string;
        name: string;
        options: Record<string, string>;
        price_xof: number;
        compare_at_price_xof: number | null;
        is_default: boolean;
      }[]
    >`
        select id, sku, name, options, price_xof, compare_at_price_xof, is_default
        from public.product_variants
        where product_id = ${row.id} and status = 'active'
        order by position, name`;
    const images = await tx<(ImageRow & { variant_id: string | null })[]>`
        select storage_path, alt_text, width, height, presentation, is_demo, variant_id
        from public.product_images where product_id = ${row.id}
        order by position`;
    const compatibility = await tx<
      { name: string; status: string; evidence: string; basis: string; is_demo: boolean }[]
    >`
        select d.name, pc.status, pc.evidence, pc.basis, pc.is_demo
        from public.product_compatibility pc
        join public.device_models d on d.id = pc.device_model_id
        where pc.product_id = ${row.id}
        order by d.name`;
    const [source] = await tx<{ source_url: string; observed_at: Date }[]>`
        select source_url, observed_at from public.product_sources where product_id = ${row.id}`;
    const availability = await availabilityFor(
      tx,
      variants.map((v) => v.id),
    );

    return {
      ...toCard(row, availability),
      description: row.description,
      warrantyMonths: row.warranty_months,
      brand: row.brand_name ? { name: row.brand_name, isDemo: row.brand_is_demo ?? false } : null,
      variants: variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        name: v.name,
        options: v.options,
        price: toXof(v.price_xof),
        compareAt: v.compare_at_price_xof === null ? undefined : toXof(v.compare_at_price_xof),
        isDefault: v.is_default,
        availability: availability.get(v.id) ?? { state: "unknown", simulated: false },
      })),
      images: images.map((i) => ({ ...toImage(i), variantId: i.variant_id })),
      compatibility: compatibility.map((c) => ({
        device: c.name,
        status: c.status as "confirmed" | "incompatible" | "unknown",
        evidence: c.evidence,
        basis: c.basis as "vendor_listing" | "staff_verified",
        isDemo: c.is_demo,
      })),
      source: source
        ? {
            url: source.source_url,
            observedAt: source.observed_at,
            editedFields: row.staff_edited_fields,
          }
        : null,
    };
  });

/** Produits de la même catégorie (repli : même univers), hors produit courant. */
async function getRelatedProductsUncached(product: ProductCard, limit = 4): Promise<ProductCard[]> {
  return withActor(asVisitor, async (tx) => {
    const rows = await tx<CardRow[]>`
      select ${CARD_COLUMNS(tx)}
      from public.products p ${CARD_JOINS(tx)}
      where p.id <> ${product.id}
        and (c.slug = ${product.categorySlug} or u.slug = ${product.universeSlug})
      order by (c.slug = ${product.categorySlug}) desc, abs(pv.price_min - ${product.priceMin}), p.name
      limit ${limit}`;
    const availability = await availabilityFor(
      tx,
      rows.map((r) => r.default_variant_id),
    );
    return rows.map((r) => toCard(r, availability));
  });
}

async function listCollectionsUncached(): Promise<CollectionSummary[]> {
  return withActor(asVisitor, async (tx) => {
    const rows = await tx<
      {
        slug: string;
        name: string;
        description: string | null;
        product_count: number;
        image: ImageRow | null;
      }[]
    >`
      select c.slug, c.name, c.description,
             (select count(*)::integer from public.collection_products cp
              join public.products p on p.id = cp.product_id where cp.collection_id = c.id) as product_count,
             (select to_jsonb(i) from (
                select pi.storage_path, pi.alt_text, pi.width, pi.height, pi.presentation
                from public.collection_products cp
                join public.products p on p.id = cp.product_id
                join public.product_images pi on pi.product_id = p.id
                where cp.collection_id = c.id
                order by cp.position, pi.position limit 1) i) as image
      from public.collections c
      order by c.position, c.name`;
    return rows
      .filter((r) => r.product_count > 0)
      .map((r) => ({
        slug: r.slug,
        name: r.name,
        description: r.description,
        productCount: r.product_count,
        image: r.image ? toImage(r.image) : null,
      }));
  });
}

async function getCollectionUncached(
  slug: string,
): Promise<{ collection: CollectionSummary; products: ProductCard[] } | null> {
  return withActor(asVisitor, async (tx) => {
    const [c] = await tx<{ id: string; slug: string; name: string; description: string | null }[]>`
      select id, slug, name, description from public.collections where slug = ${slug}`;
    if (!c) return null;
    const rows = await tx<CardRow[]>`
      select ${CARD_COLUMNS(tx)}
      from public.collection_products cp
      join public.products p on p.id = cp.product_id ${CARD_JOINS(tx)}
      where cp.collection_id = ${c.id}
      order by cp.position, p.name`;
    const availability = await availabilityFor(
      tx,
      rows.map((r) => r.default_variant_id),
    );
    const products = rows.map((r) => toCard(r, availability));
    return {
      collection: {
        slug: c.slug,
        name: c.name,
        description: c.description,
        productCount: products.length,
        image: products.find((p) => p.image)?.image ?? null,
      },
      products,
    };
  });
}

/** Sélection éditoriale : un produit avec photo par univers, du plus récent au plus ancien. */
async function getHomeSelectionUncached(limit = 8): Promise<ProductCard[]> {
  return withActor(asVisitor, async (tx) => {
    const rows = await tx<CardRow[]>`
      select * from (
        select distinct on (u.slug) ${CARD_COLUMNS(tx)}
        from public.products p ${CARD_JOINS(tx)}
        where exists (select 1 from public.product_images pi where pi.product_id = p.id)
        order by u.slug, pv.price_max desc, p.name
      ) s order by price_max desc
      limit ${limit}`;
    const availability = await availabilityFor(
      tx,
      rows.map((r) => r.default_variant_id),
    );
    return rows.map((r) => toCard(r, availability));
  });
}

/** Prix observés : utilisés pour borner le filtre budget (aucune valeur inventée). */
async function getPriceBoundsUncached(): Promise<{ min: Xof; max: Xof } | null> {
  return withActor(asVisitor, async (tx) => {
    const [row] = await tx<{ min: number | null; max: number | null }[]>`
      select min(price_xof) as min, max(price_xof) as max from public.product_variants where status = 'active'`;
    if (!row || row.min === null || row.max === null) return null;
    return { min: toXof(row.min), max: toXof(row.max) };
  });
}

/** Date du dernier relevé du catalogue sur le site officiel (affichée, jamais présumée). */
const getCatalogObservedAtUncached = async (): Promise<Date | null> =>
  withActor(asVisitor, async (tx) => {
    const [row] = await tx<{ observed_at: Date | null }[]>`
        select max(observed_at) as observed_at from public.product_sources`;
    return row?.observed_at ?? null;
  });

/** Par univers : nombre réel de produits et un visuel représentatif (produit photographié le plus cher). */
const getUniverseShowcaseUncached = async (): Promise<
  (CategoryNode & { image: ProductImage | null })[]
> => {
  const tree = await getCategoryTree();
  return withActor(asVisitor, async (tx) => {
    const rows = await tx<{ universe_slug: string; image: ImageRow | null }[]>`
        select distinct on (u.slug) u.slug as universe_slug,
               (select to_jsonb(i) from (
                  select storage_path, alt_text, width, height, presentation from public.product_images
                  where product_id = p.id order by variant_id nulls first, position limit 1) i) as image
        from public.products p
        join public.categories c on c.id = p.category_id
        join public.categories u on u.id = c.parent_id
        join lateral (select max(price_xof) as price from public.product_variants v
                      where v.product_id = p.id and v.status = 'active') pv on true
        where exists (select 1 from public.product_images pi where pi.product_id = p.id)
        order by u.slug, pv.price desc nulls last, p.name`;
    const images = new Map(rows.map((r) => [r.universe_slug, r.image ? toImage(r.image) : null]));
    return tree.map((u) => ({ ...u, image: images.get(u.slug) ?? null }));
  });
};

/** Produit mis en avant : le plus cher du catalogue disposant d'une photo et d'une description. */
async function getSpotlightProductUncached(
  excludeIds: string[] = [],
): Promise<ProductDetail | null> {
  const slug = await withActor(asVisitor, async (tx) => {
    const [row] = await tx<{ slug: string }[]>`
      select p.slug from public.products p
      join lateral (select max(price_xof) as price from public.product_variants v
                    where v.product_id = p.id and v.status = 'active') pv on pv.price is not null
      where p.description is not null
        and exists (select 1 from public.product_images pi where pi.product_id = p.id)
        and not (p.id = any(${excludeIds}::uuid[]))
      order by pv.price desc, p.name limit 1`;
    return row?.slug ?? null;
  });
  return slug ? getProductBySlug(slug) : null;
}

/** Journalise une recherche sans résultat (terme normalisé, sans donnée personnelle). */
export async function recordSearchMiss(term: string): Promise<void> {
  try {
    // Réservée au serveur (migration 20261210120000) : jamais appelable depuis le navigateur.
    await withActor(asService, async (tx) => {
      await tx`select public.record_search_miss(${term})`;
    });
  } catch {
    // Statistique non critique : un échec ne doit jamais bloquer l'affichage.
  }
}

/** Cartes de produits publiés, dans l'ordre des slugs demandés (favoris locaux). */
async function listProductsBySlugsUncached(slugs: readonly string[]): Promise<ProductCard[]> {
  if (slugs.length === 0) return [];
  return withActor(asVisitor, async (tx) => {
    const rows = await tx<CardRow[]>`
      select ${CARD_COLUMNS(tx)}
      from public.products p ${CARD_JOINS(tx)}
      where p.slug = any(${[...slugs]}::text[])`;
    const availability = await availabilityFor(
      tx,
      rows.map((r) => r.default_variant_id),
    );
    const bySlug = new Map(rows.map((r) => [r.slug, toCard(r, availability)]));
    return slugs.flatMap((slug) => bySlug.get(slug) ?? []);
  });
}

/**
 * Modèles d'appareils ayant au moins une compatibilité confirmée, par famille. Les
 * vérifications fictives de démonstration ne guident jamais le choix (D-054).
 */
async function listDeviceModelsUncached(): Promise<
  { slug: string; name: string; family: string | null; productCount: number }[]
> {
  return withActor(asVisitor, async (tx) => {
    const rows = await tx<
      { slug: string; name: string; family: string | null; product_count: number }[]
    >`
      select dm.slug, dm.name, dm.family, count(distinct p.id)::integer as product_count
        from public.device_models dm
        join public.product_compatibility pc on pc.device_model_id = dm.id and pc.status = 'confirmed'
                                             and not pc.is_demo
        join public.products p on p.id = pc.product_id
       group by dm.id
       order by dm.family nulls last, dm.name`;
    return rows.map((r) => ({
      slug: r.slug,
      name: r.name,
      family: r.family,
      productCount: r.product_count,
    }));
  });
}

/** Produits publiés confirmés compatibles avec un modèle d'appareil (hors fictif). */
async function listProductsForDeviceUncached(deviceSlug: string): Promise<ProductCard[]> {
  return withActor(asVisitor, async (tx) => {
    const rows = await tx<CardRow[]>`
      select ${CARD_COLUMNS(tx)}
      from public.products p ${CARD_JOINS(tx)}
      where exists (select 1 from public.product_compatibility pc
                      join public.device_models dm on dm.id = pc.device_model_id
                     where pc.product_id = p.id and pc.status = 'confirmed' and not pc.is_demo
                       and dm.slug = ${deviceSlug})
      order by pv.price_min, p.name`;
    const availability = await availabilityFor(
      tx,
      rows.map((r) => r.default_variant_id),
    );
    return rows.map((r) => toCard(r, availability));
  });
}

/*
 * Lectures publiques mises en cache (D-062) : identiques pour tous les visiteurs, partagées
 * entre requêtes pendant une minute et invalidées par la console (`revalidatePath`). React
 * `cache()` évite en plus les doubles appels au sein d'un même rendu.
 */
export const getCategoryTree = cache(
  publicCache(getCategoryTreeUncached, "catalog:getCategoryTree"),
);
export const getProductBySlug = cache(
  publicCache(getProductBySlugUncached, "catalog:getProductBySlug", (product) =>
    product?.source
      ? {
          ...product,
          source: {
            ...product.source,
            observedAt: reviveDate(product.source.observedAt) ?? new Date(0),
          },
        }
      : product,
  ),
);
export const getCatalogObservedAt = cache(
  publicCache(getCatalogObservedAtUncached, "catalog:getCatalogObservedAt", reviveDate),
);
export const getUniverseShowcase = cache(
  publicCache(getUniverseShowcaseUncached, "catalog:getUniverseShowcase"),
);
export const listProducts = publicCache(listProductsUncached, "catalog:listProducts");
export const getRelatedProducts = publicCache(
  getRelatedProductsUncached,
  "catalog:getRelatedProducts",
);
export const listCollections = publicCache(listCollectionsUncached, "catalog:listCollections");
export const getCollection = publicCache(getCollectionUncached, "catalog:getCollection");
export const getHomeSelection = publicCache(getHomeSelectionUncached, "catalog:getHomeSelection");
export const getPriceBounds = publicCache(getPriceBoundsUncached, "catalog:getPriceBounds");
export const getSpotlightProduct = publicCache(
  getSpotlightProductUncached,
  "catalog:getSpotlightProduct",
);
export const listProductsBySlugs = publicCache(
  listProductsBySlugsUncached,
  "catalog:listProductsBySlugs",
);
export const listDeviceModels = publicCache(listDeviceModelsUncached, "catalog:listDeviceModels");
export const listProductsForDevice = publicCache(
  listProductsForDeviceUncached,
  "catalog:listProductsForDevice",
);
