import { randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import {
  getRenderableDocument,
  issueOrderDocument,
  listOrderDocuments,
  voidOrderDocument,
} from "@/features/documents/server/documents";
import { quickSaleSchema } from "@/features/quick-sale/rules";
import { createQuickSale } from "@/features/quick-sale/server/quick-sale";
import { asService, withActor } from "@/server/db/client";
import { renderOrderDocumentPdf } from "@/server/documents/render-pdf";

// Comptes d'équipe FICTIFS chargés par scripts/db/dev-fixtures.sql.
const OPERATOR = "d0000000-0000-4000-8000-000000000004";
const CATALOG = "d0000000-0000-4000-8000-000000000003";
const SUPPORT = "d0000000-0000-4000-8000-000000000005";

let order: { id: string; number: string };

beforeAll(async () => {
  const variant = await withActor(asService, async (tx) => {
    const [row] = await tx<{ id: string; price: number }[]>`
      select v.id, v.price_xof::int as price from public.product_variants v
      join public.inventory_levels il on il.variant_id = v.id
      join public.products p on p.id = v.product_id
      where p.status = 'active' and v.status = 'active' and il.available >= 2
      order by il.available desc, v.sku limit 1`;
    if (!row) throw new Error("aucun stock de test");
    return row;
  });
  const sale = await createQuickSale(
    OPERATOR,
    quickSaleSchema.parse({
      lines: [{ variantId: variant.id, quantity: 1 }],
      expectedSubtotal: variant.price,
      channel: "physical",
      payment: "cash",
      handover: "immediate",
      paid: true,
      contactName: "[DÉMO] Client documents",
      contactPhone: "77 000 01 80",
      zoneId: null,
      idempotencyKey: `it-docs-${randomUUID()}`,
    }),
  );
  if (!sale.ok) throw new Error("vente de test refusée");
  const [row] = await withActor(
    asService,
    (tx) => tx<{ id: string }[]>`
    select id from public.orders where order_number = ${sale.orderNumber}`,
  );
  order = { id: row?.id ?? "", number: sale.orderNumber };
});

describe("documents de commande (intégration, D-048)", () => {
  it("reçu émis puis rendu en PDF depuis son contenu figé ; émission idempotente", async () => {
    const issued = await issueOrderDocument(OPERATOR, order.id, "receipt");
    expect(issued).toMatchObject({ ok: true, created: true });
    if (!issued.ok) return;
    expect(issued.number).toMatch(/^RC-\d{4}-\d{6}$/);
    expect(await issueOrderDocument(OPERATOR, order.id, "receipt")).toMatchObject({
      ok: true,
      created: false,
      number: issued.number,
    });

    const document = await getRenderableDocument(OPERATOR, issued.number);
    expect(document?.snapshot.order_number).toBe(order.number);
    expect(document?.isDemo).toBe(true);
    const pdf = await renderOrderDocumentPdf(document!);
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("remise au comptoir : pas de bon de livraison (message explicite)", async () => {
    const outcome = await issueOrderDocument(OPERATOR, order.id, "delivery_note");
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.message).toMatch(/pas disponible/);
  });

  it("service client : consulte, n'émet pas ; catalogue : ne voit rien", async () => {
    const [doc] = await listOrderDocuments(SUPPORT, order.id);
    expect(doc?.kind).toBe("receipt");
    expect(await issueOrderDocument(SUPPORT, order.id, "preparation")).toMatchObject({ ok: false });
    expect(await listOrderDocuments(CATALOG, order.id)).toEqual([]);
    expect(await getRenderableDocument(CATALOG, doc?.number ?? "")).toBeNull();
    expect(await getRenderableDocument(SUPPORT, "RC-2026-ABCDEF")).toBeNull();
  });

  it("annulation motivée : document conservé et marqué annulé", async () => {
    const [doc] = await listOrderDocuments(OPERATOR, order.id);
    expect(await voidOrderDocument(OPERATOR, doc?.id ?? "", "   ")).toMatchObject({ ok: false });
    expect(await voidOrderDocument(OPERATOR, doc?.id ?? "", "[DÉMO] Erreur")).toMatchObject({
      ok: true,
    });
    const rendered = await getRenderableDocument(OPERATOR, doc?.number ?? "");
    expect(rendered?.voided?.reason).toBe("[DÉMO] Erreur");
    const [after] = await listOrderDocuments(OPERATOR, order.id);
    expect(after?.voided).not.toBeNull();
  });
});
