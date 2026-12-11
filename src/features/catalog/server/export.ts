import "server-only";

import { asUser, withActor } from "@/server/db/client";

import type { CatalogFilter } from "../admin-rules";
import { IMPORT_FIELD_INFO, IMPORT_FIELDS } from "../import/format";

import { filterCondition } from "./admin-catalog";

/** Plafond d'un export : bien au-delà du catalogue actuel, borne la requête et le fichier. */
export const CATALOG_EXPORT_MAX_ROWS = 5000;

export interface CatalogExportOptions {
  /** `margins.view` : colonne des coûts d'achat (lecture seule, jamais réimportée). */
  costs: boolean;
  /** `inventory.read` : colonne du stock disponible (lecture seule). */
  stock: boolean;
}

export interface CatalogExport {
  rows: string[][];
  truncated: boolean;
}

/**
 * Export du catalogue (AD-02 « export limité par droit », D-052) : une ligne par variante,
 * mêmes colonnes que le modèle d'import (le fichier se réimporte tel quel), puis des
 * colonnes en lecture seule ignorées à l'import. Lecture sous l'identité de l'agent : RLS
 * s'applique en plus des options (un coût masqué par RLS n'est jamais présenté comme vide).
 */
export async function exportCatalog(
  userId: string,
  query: { filter: CatalogFilter; categoryId: string | null; q: string | null },
  options: CatalogExportOptions,
): Promise<CatalogExport> {
  const term = query.q?.trim().slice(0, 80) ?? "";
  const like = `%${term.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  return withActor(asUser(userId), async (tx) => {
    const rows = await tx<
      {
        sku: string;
        product: string;
        variant: string;
        price: string;
        compare_at: string | null;
        category: string | null;
        short_description: string | null;
        description: string | null;
        warranty_months: number | null;
        variant_status: string;
        product_status: string;
        is_demo: boolean;
        cost: string | null;
        available: number | null;
      }[]
    >`
      select v.sku, p.name as product, v.name as variant, v.price_xof::text as price,
             v.compare_at_price_xof::text as compare_at, c.slug::text as category,
             p.short_description, p.description, p.warranty_months,
             v.status::text as variant_status, p.status::text as product_status, p.is_demo,
             ${options.costs ? tx`(select vc.cost_price_xof::text from public.variant_costs vc where vc.variant_id = v.id)` : tx`null::text`} as cost,
             ${options.stock ? tx`(select il.available from public.inventory_levels il where il.variant_id = v.id)` : tx`null::integer`} as available
      from public.product_variants v
      join public.products p on p.id = v.product_id
      left join public.categories c on c.id = p.category_id
      where ${filterCondition(tx, query.filter)}
        and (${query.categoryId}::uuid is null or p.category_id = ${query.categoryId}::uuid)
        and (${term === ""} or p.name ilike ${like} or p.slug ilike ${like} or v.sku ilike ${like})
      order by p.name, v.is_default desc, v.position, v.sku
      limit ${CATALOG_EXPORT_MAX_ROWS + 1}`;

    const headers: string[] = IMPORT_FIELDS.map((field) => IMPORT_FIELD_INFO[field].header);
    headers.push("statut_produit", "fictif");
    if (options.stock) headers.push("disponible");
    if (options.costs) headers.push("cout_xof");

    const PRODUCT_STATUS: Record<string, string> = {
      active: "publie",
      draft: "brouillon",
      archived: "archive",
    };
    const body = rows.slice(0, CATALOG_EXPORT_MAX_ROWS).map((r) => {
      const line = [
        r.sku,
        r.product,
        r.variant,
        r.price,
        r.compare_at ?? "",
        r.category ?? "",
        r.short_description ?? "",
        r.description ?? "",
        r.warranty_months === null ? "" : String(r.warranty_months),
        r.variant_status === "archived" ? "archivee" : "active",
        PRODUCT_STATUS[r.product_status] ?? r.product_status,
        r.is_demo ? "oui" : "non",
      ];
      if (options.stock) line.push(r.available === null ? "" : String(r.available));
      if (options.costs) line.push(r.cost ?? "");
      return line;
    });
    return { rows: [headers, ...body], truncated: rows.length > CATALOG_EXPORT_MAX_ROWS };
  });
}
