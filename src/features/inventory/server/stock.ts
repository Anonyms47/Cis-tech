import "server-only";

import { asUser, withActor, type Tx } from "@/server/db/client";

import type { StockFilter, StockReason } from "../stock-rules";

/**
 * Stock côté équipe. Lecture sous l'identité de l'agent (`inventory.read`, RLS) ;
 * écriture uniquement par `public.adjust_stock` (permission, motif, idempotence, borne).
 * Les quantités de la démonstration sont FICTIVES (`is_demo`) : le stock réel n'est pas connu.
 */

export const STOCK_PAGE_SIZE = 25;

export interface StockRow {
  variantId: string;
  productName: string;
  productSlug: string;
  variantName: string;
  sku: string;
  onHand: number;
  reserved: number;
  available: number;
  inTransit: number;
  quarantine: number;
  isDemo: boolean;
}

type RawStock = {
  variant_id: string;
  product_name: string;
  product_slug: string;
  variant_name: string;
  sku: string;
  on_hand: number;
  reserved: number;
  available: number;
  in_transit: number;
  quarantine: number;
  is_demo: boolean;
};

function filterCondition(tx: Tx, filter: StockFilter, threshold: number | null) {
  switch (filter) {
    case "ruptures":
      return tx`coalesce(il.available, 0) <= 0`;
    case "faible":
      return threshold === null
        ? tx`false`
        : tx`coalesce(il.available, 0) > 0 and il.available <= ${threshold}`;
    case "reserve":
      return tx`coalesce(il.reserved, 0) > 0`;
    case "quarantaine":
      return tx`coalesce(il.quarantine, 0) > 0`;
    default:
      return tx`true`;
  }
}

/** Seuil de stock faible : paramètre commercial NON fourni par CIS-TECH tant qu'il est vide. */
async function lowStockThreshold(tx: Tx): Promise<number | null> {
  const [row] = await tx<{ v: number | null }[]>`
    select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::int end as v
    from public.settings where key = 'inventory.low_stock_threshold'`;
  return row?.v ?? null;
}

export async function listStock(
  userId: string,
  query: { filter: StockFilter; q: string | null; page: number },
): Promise<{ rows: StockRow[]; total: number; threshold: number | null }> {
  const offset = (Math.max(1, query.page) - 1) * STOCK_PAGE_SIZE;
  const term = query.q?.trim().slice(0, 80) ?? "";
  const like = `%${term.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  return withActor(asUser(userId), async (tx) => {
    const threshold = await lowStockThreshold(tx);
    const rows = await tx<(RawStock & { full_count: number })[]>`
      select v.id as variant_id, p.name as product_name, p.slug as product_slug, v.name as variant_name,
             v.sku, coalesce(il.on_hand, 0) as on_hand, coalesce(il.reserved, 0) as reserved,
             coalesce(il.available, 0) as available, coalesce(il.in_transit, 0) as in_transit,
             coalesce(il.quarantine, 0) as quarantine, coalesce(il.is_demo, false) as is_demo,
             count(*) over ()::int as full_count
      from public.product_variants v
      join public.products p on p.id = v.product_id
      left join public.inventory_levels il on il.variant_id = v.id
      where p.status <> 'archived'
        -- Sans inventory.read, les niveaux sont masqués par RLS : ne pas présenter de zéros.
        and (select public.has_permission('inventory.read'))
        and ${filterCondition(tx, query.filter, threshold)}
        and (${term === ""} or p.name ilike ${like} or v.sku ilike ${like} or v.name ilike ${like})
      order by coalesce(il.available, 0) <= 0 desc, p.name, v.position, v.sku
      limit ${STOCK_PAGE_SIZE} offset ${offset}`;
    return {
      threshold,
      total: rows[0]?.full_count ?? 0,
      rows: rows.map((r) => ({
        variantId: r.variant_id,
        productName: r.product_name,
        productSlug: r.product_slug,
        variantName: r.variant_name,
        sku: r.sku,
        onHand: r.on_hand,
        reserved: r.reserved,
        available: r.available,
        inTransit: r.in_transit,
        quarantine: r.quarantine,
        isDemo: r.is_demo,
      })),
    };
  });
}

export interface StockSummary {
  outOfStock: number;
  low: number | null;
  reserved: number;
  quarantine: number;
  threshold: number | null;
  /** Vrai si les quantités affichées sont fictives (démonstration). */
  demoQuantities: boolean;
}

export async function getStockSummary(userId: string): Promise<StockSummary> {
  return withActor(asUser(userId), async (tx) => {
    const threshold = await lowStockThreshold(tx);
    const [row] = await tx<
      { out: number; low: number; reserved: number; quarantine: number; demo: boolean }[]
    >`
      select count(*) filter (where coalesce(il.available, 0) <= 0)::int as out,
             count(*) filter (where ${threshold !== null} and coalesce(il.available, 0) > 0
                                and il.available <= ${threshold ?? 0})::int as low,
             count(*) filter (where coalesce(il.reserved, 0) > 0)::int as reserved,
             count(*) filter (where coalesce(il.quarantine, 0) > 0)::int as quarantine,
             coalesce(bool_or(il.is_demo), false) as demo
      from public.product_variants v
      join public.products p on p.id = v.product_id and p.status = 'active'
      left join public.inventory_levels il on il.variant_id = v.id
      where (select public.has_permission('inventory.read'))`;
    return {
      outOfStock: row?.out ?? 0,
      low: threshold === null ? null : (row?.low ?? 0),
      reserved: row?.reserved ?? 0,
      quarantine: row?.quarantine ?? 0,
      threshold,
      demoQuantities: row?.demo ?? false,
    };
  });
}

export interface StockMovement {
  id: number;
  reason: string;
  delta: number;
  reservedDelta: number;
  resultingOnHand: number;
  note: string | null;
  orderNumber: string | null;
  actor: string | null;
  at: Date;
}

export async function listMovements(userId: string, variantId: string): Promise<StockMovement[]> {
  return withActor(asUser(userId), async (tx) => {
    const rows = await tx<
      {
        id: number;
        reason: string;
        quantity_delta: number;
        reserved_delta: number;
        resulting_on_hand: number;
        note: string | null;
        order_number: string | null;
        actor: string | null;
        created_at: Date;
      }[]
    >`
      select m.id, m.reason::text, m.quantity_delta, m.reserved_delta, m.resulting_on_hand, m.note,
             o.order_number, m.created_at,
             case when m.actor_id is null then null
                  else coalesce((select p.display_name from public.profiles p where p.id = m.actor_id), 'Membre de l''équipe') end as actor
      from public.stock_movements m
      left join public.orders o on o.id = m.order_id
      where m.variant_id = ${variantId}::uuid
      order by m.id desc limit 15`;
    return rows.map((r) => ({
      id: r.id,
      reason: r.reason,
      delta: r.quantity_delta,
      reservedDelta: r.reserved_delta,
      resultingOnHand: r.resulting_on_hand,
      note: r.note,
      orderNumber: r.order_number,
      actor: r.actor,
      at: r.created_at,
    }));
  });
}

export type AdjustOutcome =
  { ok: true; onHand: number; available: number } | { ok: false; message: string };

const ADJUST_HINTS: Record<string, string> = {
  insufficient_stock:
    "Sortie impossible : elle dépasserait le stock disponible (le stock réservé par des commandes confirmées est protégé).",
  invalid_direction:
    "Sens incohérent avec le motif choisi (une réception ajoute, une casse retire).",
  note_required: "Un motif écrit est obligatoire.",
  invalid_quantity: "Quantité invalide.",
  invalid_reason: "Motif non autorisé.",
};

export async function adjustStock(
  userId: string,
  input: {
    variantId: string;
    delta: number;
    reason: StockReason;
    note: string;
    idempotencyKey: string;
  },
): Promise<AdjustOutcome> {
  try {
    const [row] = await withActor(
      asUser(userId),
      (tx) => tx<{ r: { on_hand: number; available: number } }[]>`
      select public.adjust_stock(${input.variantId}::uuid, ${input.delta}::int,
                                 ${input.reason}::public.stock_movement_reason, ${input.note},
                                 ${input.idempotencyKey}) as r`,
    );
    return { ok: true, onHand: row?.r.on_hand ?? 0, available: row?.r.available ?? 0 };
  } catch (error) {
    const { code, hint } =
      typeof error === "object" && error !== null
        ? (error as { code?: string; hint?: string })
        : {};
    if (code === "42501")
      return { ok: false, message: "Vous n'avez pas le droit d'ajuster le stock." };
    if (code === "P0002") return { ok: false, message: "Article introuvable." };
    if (hint && ADJUST_HINTS[hint]) return { ok: false, message: ADJUST_HINTS[hint] };
    throw error;
  }
}
