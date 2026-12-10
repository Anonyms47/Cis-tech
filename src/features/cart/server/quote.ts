import "server-only";

import { addXof, lineTotal, toXof } from "@/lib/commerce/money";
import { asVisitor, withActor } from "@/server/db/client";
import { availabilityFor, toImage, type ImageRow } from "@/features/catalog/server/catalog";

import type { CartLineInput, CartQuote, QuotedLine } from "../types";

type VariantRow = {
  id: string;
  sku: string;
  name: string;
  options: Record<string, unknown>;
  price_xof: number;
  product_slug: string;
  product_name: string;
  variant_count: number;
  image: ImageRow | null;
};

function stringOptions(options: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(options).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

/**
 * Chiffre un panier : prix, noms et disponibilité relus en base sous le rôle anon (RLS :
 * produits et variantes publiés uniquement). Le navigateur ne fournit que des identifiants.
 * Ce chiffrage est INDICATIF : le moteur de commande recalcule tout à la création.
 */
export async function quoteLines(input: readonly CartLineInput[]): Promise<CartQuote> {
  if (input.length === 0) {
    return { lines: [], missing: [], subtotal: toXof(0), itemCount: 0, orderable: false };
  }
  const ids = input.map((line) => line.variantId);
  return withActor(asVisitor, async (tx) => {
    const rows = await tx<VariantRow[]>`
      select v.id, v.sku, v.name, v.options, v.price_xof,
             p.slug as product_slug, p.name as product_name,
             (select count(*)::integer from public.product_variants v2
               where v2.product_id = p.id and v2.status = 'active') as variant_count,
             (select to_jsonb(i) from (
                select storage_path, alt_text, width, height, presentation
                  from public.product_images pi
                 where pi.product_id = p.id and (pi.variant_id is null or pi.variant_id = v.id)
                 order by (pi.variant_id = v.id) desc nulls last, pi.position
                 limit 1) i) as image
        from public.product_variants v
        join public.products p on p.id = v.product_id
       where v.id = any(${ids}::uuid[]) and v.status = 'active' and p.status = 'active'`;
    const byId = new Map(rows.map((row) => [row.id, row]));
    const availability = await availabilityFor(
      tx,
      rows.map((row) => row.id),
    );

    const lines: QuotedLine[] = [];
    const missing: string[] = [];
    for (const requested of input) {
      const row = byId.get(requested.variantId);
      if (!row) {
        missing.push(requested.variantId);
        continue;
      }
      const unitPrice = toXof(row.price_xof);
      const state = availability.get(row.id) ?? { state: "unknown" as const, simulated: false };
      lines.push({
        variantId: row.id,
        productSlug: row.product_slug,
        productName: row.product_name,
        variantName: row.variant_count > 1 ? row.name : null,
        sku: row.sku,
        options: stringOptions(row.options),
        unitPrice,
        quantity: requested.quantity,
        lineTotal: lineTotal(unitPrice, requested.quantity),
        image: row.image ? toImage(row.image) : null,
        availability: state,
        issue: state.state === "out_of_stock" ? "out_of_stock" : null,
      });
    }
    const orderableLines = lines.filter((line) => line.issue === null);
    return {
      lines,
      missing,
      subtotal: addXof(...orderableLines.map((line) => line.lineTotal)),
      itemCount: orderableLines.reduce((sum, line) => sum + line.quantity, 0),
      orderable: orderableLines.length > 0 && orderableLines.length === lines.length,
    };
  });
}
