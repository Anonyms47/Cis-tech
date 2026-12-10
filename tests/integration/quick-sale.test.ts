import { randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import { quickSaleSchema } from "@/features/quick-sale/rules";
import { createQuickSale, searchSellableVariants } from "@/features/quick-sale/server/quick-sale";
import { asService, withActor } from "@/server/db/client";

// Comptes d'équipe FICTIFS chargés par scripts/db/dev-fixtures.sql.
const OPERATOR = "d0000000-0000-4000-8000-000000000004";
const SUPPORT = "d0000000-0000-4000-8000-000000000005";

let variant: { id: string; sku: string; price: number; available: number };

async function stockOf(id: string) {
  return withActor(asService, async (tx) => {
    const [row] = await tx<{ on_hand: number; reserved: number }[]>`
      select on_hand, reserved from public.inventory_levels where variant_id = ${id}::uuid`;
    return row;
  });
}

function sale(overrides: Record<string, unknown> = {}) {
  return quickSaleSchema.parse({
    lines: [{ variantId: variant.id, quantity: 1 }],
    expectedSubtotal: variant.price,
    channel: "physical",
    payment: "cash",
    handover: "immediate",
    paid: true,
    contactName: "[DÉMO] Client vente rapide",
    contactPhone: "77 000 01 70",
    zoneId: null,
    idempotencyKey: `it-quick-${randomUUID()}`,
    ...overrides,
  });
}

beforeAll(async () => {
  variant = await withActor(asService, async (tx) => {
    const [row] = await tx<{ id: string; sku: string; price: number; available: number }[]>`
      select v.id, v.sku, v.price_xof::int as price, il.available from public.product_variants v
      join public.inventory_levels il on il.variant_id = v.id
      join public.products p on p.id = v.product_id
      where p.status = 'active' and v.status = 'active' and il.available >= 4
      order by il.available desc, v.sku limit 1`;
    if (!row) throw new Error("aucun stock de test");
    return row;
  });
});

describe("vente rapide (intégration)", () => {
  it("recherche par référence : article trouvé, prix et disponible lus en base", async () => {
    const items = await searchSellableVariants(OPERATOR, variant.sku);
    expect(items[0]).toMatchObject({ variantId: variant.id, price: variant.price });
    expect(items[0]?.available).toBe(variant.available);
  });

  it("remise immédiate : commande clôturée, stock sorti, rejeu sans double effet", async () => {
    const before = await stockOf(variant.id);
    const data = sale();
    const first = await createQuickSale(OPERATOR, data);
    expect(first).toMatchObject({ ok: true, replayed: false, isDemo: true });
    const again = await createQuickSale(OPERATOR, data);
    expect(again).toMatchObject({ ok: true, replayed: true });
    if (first.ok && again.ok) expect(again.orderNumber).toBe(first.orderNumber);
    const after = await stockOf(variant.id);
    expect(after?.on_hand).toBe((before?.on_hand ?? 0) - 1);
    expect(after?.reserved).toBe(before?.reserved);
  });

  it("prix modifié depuis la saisie : refus explicite, rien n'est créé", async () => {
    const result = await createQuickSale(OPERATOR, sale({ expectedSubtotal: variant.price + 1 }));
    expect(result).toMatchObject({ ok: false, reason: "price_changed" });
  });

  it("agent sans orders.manage : refus en base", async () => {
    const result = await createQuickSale(SUPPORT, sale());
    expect(result).toMatchObject({ ok: false, reason: "not_allowed" });
  });
});
