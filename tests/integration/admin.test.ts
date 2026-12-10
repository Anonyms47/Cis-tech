import { randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import {
  adjustStock,
  getStockSummary,
  listMovements,
  listStock,
} from "@/features/inventory/server/stock";
import {
  addOrderNote,
  assignOrder,
  countOrdersByQueue,
  getAdminOrder,
  getDashboardOrders,
  listAdminOrders,
  listOrderAssignees,
  transitionOrder,
} from "@/features/orders/server/admin-orders";
import { ORDER_QUEUES } from "@/features/orders/workflow";
import { asService, withActor } from "@/server/db/client";

// Comptes d'équipe FICTIFS chargés par scripts/db/dev-fixtures.sql.
const OWNER = "d0000000-0000-4000-8000-000000000001";
const MANAGER = "d0000000-0000-4000-8000-000000000002";
const CATALOG = "d0000000-0000-4000-8000-000000000003";
const OPERATOR = "d0000000-0000-4000-8000-000000000004";
const SUPPORT = "d0000000-0000-4000-8000-000000000005";

let order: { id: string; number: string; variantId: string; sku: string };

beforeAll(async () => {
  order = await withActor(asService, async (tx) => {
    const [variant] = await tx<{ id: string; sku: string }[]>`
      select v.id, v.sku from public.product_variants v
      join public.inventory_levels il on il.variant_id = v.id
      join public.products p on p.id = v.product_id
      where p.status = 'active' and il.available >= 5 order by v.sku limit 1`;
    if (!variant) throw new Error("aucun stock de test");
    const payload = {
      lines: [{ variant_id: variant.id, quantity: 2 }],
      contact: { name: "[DÉMO] Client intégration console", phone: "+221770000160" },
      delivery: { district: "Plateau", landmark: "Repère fictif" },
      payment_method: "cash_on_delivery",
    };
    const [row] = await tx<{ id: string }[]>`
      select (private.place_order(${tx.json(payload)}, ${`it-admin-${randomUUID()}`}, ${"c".repeat(64)}, true) ->> 'order_id') as id`;
    const [created] = await tx<{ order_number: string }[]>`
      select order_number from public.orders where id = ${row?.id ?? ""}::uuid`;
    return {
      id: row?.id ?? "",
      number: created?.order_number ?? "",
      variantId: variant.id,
      sku: variant.sku,
    };
  });
});

describe("console : lectures des commandes (RLS sous l'identité de l'agent)", () => {
  it("chaque file se filtre en SQL sans erreur et ne renvoie que ses états", async () => {
    for (const queue of ORDER_QUEUES) {
      const { rows } = await listAdminOrders(OPERATOR, { queue: queue.key, q: null, page: 1 });
      for (const row of rows) {
        const ok = queue.clauses.some((clause) =>
          Object.entries(clause).every(([axis, values]) =>
            (values as readonly string[]).includes(
              row[axis as "commercial" | "fulfillment" | "payment"],
            ),
          ),
        );
        expect(ok, `${queue.key} : ${row.orderNumber}`).toBe(true);
      }
    }
  });

  it("recherche par référence, nom et chiffres du téléphone", async () => {
    const byNumber = await listAdminOrders(OPERATOR, { queue: null, q: order.number, page: 1 });
    expect(byNumber.rows.map((r) => r.orderNumber)).toEqual([order.number]);
    const byName = await listAdminOrders(OPERATOR, {
      queue: null,
      q: "intégration console",
      page: 1,
    });
    expect(byName.rows.some((r) => r.id === order.id)).toBe(true);
    const byPhone = await listAdminOrders(OPERATOR, { queue: null, q: "77 000 01 60", page: 1 });
    expect(byPhone.rows.some((r) => r.id === order.id)).toBe(true);
    const wildcard = await listAdminOrders(OPERATOR, { queue: null, q: "%", page: 1 });
    expect(wildcard.total).toBe(0);
  });

  it("compteurs cohérents avec la liste ; rôle sans orders.read : rien", async () => {
    const counts = await countOrdersByQueue(MANAGER);
    const { total } = await listAdminOrders(MANAGER, { queue: "a-confirmer", q: null, page: 1 });
    expect(counts["a-confirmer"]).toBe(total);
    expect(counts["a-confirmer"]).toBeGreaterThan(0);
    const none = await countOrdersByQueue(CATALOG);
    expect(Object.values(none).every((n) => n === 0)).toBe(true);
    expect((await listAdminOrders(CATALOG, { queue: null, q: null, page: 1 })).total).toBe(0);
    expect(await getAdminOrder(CATALOG, order.number)).toBeNull();
    const dashboard = await getDashboardOrders(MANAGER);
    expect(dashboard.oldestRequests.length).toBeGreaterThan(0);
  });

  it("détail : lignes figées, stock visible selon le rôle, règles de transition", async () => {
    const detail = await getAdminOrder(OPERATOR, order.number);
    expect(detail?.lines[0]).toMatchObject({ sku: order.sku, quantity: 2 });
    expect(detail?.lines[0]?.available).not.toBeNull();
    expect(detail?.rules.length).toBeGreaterThan(10);
    const support = await getAdminOrder(SUPPORT, order.number);
    expect(support?.lines[0]?.available).toBeNull(); // pas de inventory.read
  });
});

describe("console : écritures contrôlées", () => {
  it("service client : transition et note refusées", async () => {
    const outcome = await transitionOrder(SUPPORT, {
      orderId: order.id,
      axis: "commercial",
      to: "confirmed",
      expectedVersion: 1,
      reason: null,
    });
    expect(outcome).toMatchObject({ ok: false, reason: "not_allowed" });
    expect(await addOrderNote(SUPPORT, order.id, "x")).toBe(false);
  });

  it("confirmation : version incrémentée ; version périmée refusée ; stock réservé", async () => {
    const before = await listStock(OPERATOR, { filter: "tous", q: order.sku, page: 1 });
    const confirmed = await transitionOrder(OPERATOR, {
      orderId: order.id,
      axis: "commercial",
      to: "confirmed",
      expectedVersion: 1,
      reason: null,
    });
    expect(confirmed).toEqual({ ok: true, version: 2 });
    const stale = await transitionOrder(MANAGER, {
      orderId: order.id,
      axis: "fulfillment",
      to: "preparing",
      expectedVersion: 1,
      reason: null,
    });
    expect(stale).toMatchObject({ ok: false, reason: "version_conflict" });
    const after = await listStock(OPERATOR, { filter: "tous", q: order.sku, page: 1 });
    expect(after.rows[0]?.reserved).toBe((before.rows[0]?.reserved ?? 0) + 2);
    expect(after.rows[0]?.available).toBe((before.rows[0]?.available ?? 0) - 2);
  });

  it("note interne attribuée à l'agent", async () => {
    expect(await addOrderNote(OPERATOR, order.id, "[DÉMO] Rappel effectué")).toBe(true);
    const detail = await getAdminOrder(OPERATOR, order.number);
    expect(detail?.events.find((e) => e.axis === "note")).toMatchObject({
      reason: "[DÉMO] Rappel effectué",
      actor: "[DÉMO] Commandes",
    });
  });

  it("ajustement de stock : permission, idempotence, protection du réservé", async () => {
    const key = randomUUID();
    const input = {
      variantId: order.variantId,
      delta: 3,
      reason: "purchase_receipt" as const,
      note: "Réception [TEST]",
      idempotencyKey: key,
    };
    expect(await adjustStock(OPERATOR, input)).toMatchObject({ ok: false });
    const first = await adjustStock(MANAGER, input);
    const replay = await adjustStock(MANAGER, input);
    expect(first.ok && replay.ok && first.onHand === replay.onHand).toBe(true);
    const tooMuch = await adjustStock(OWNER, {
      ...input,
      delta: -10_000,
      reason: "damage",
      idempotencyKey: randomUUID(),
    });
    expect(tooMuch).toMatchObject({ ok: false });
    if (!tooMuch.ok) expect(tooMuch.message).toContain("dépasserait");
    const movements = await listMovements(MANAGER, order.variantId);
    expect(movements.filter((m) => m.note === "Réception [TEST]")).toHaveLength(1);
    expect(
      movements.some((m) => m.reason === "reservation" && m.orderNumber === order.number),
    ).toBe(true);
  });

  it("filtres du stock et résumé", async () => {
    for (const filter of ["tous", "ruptures", "faible", "reserve", "quarantaine"] as const) {
      const { rows } = await listStock(MANAGER, { filter, q: null, page: 1 });
      if (filter === "ruptures") expect(rows.every((r) => r.available <= 0)).toBe(true);
      if (filter === "reserve") expect(rows.every((r) => r.reserved > 0)).toBe(true);
      if (filter === "faible") expect(rows).toEqual([]); // seuil non défini
    }
    const summary = await getStockSummary(MANAGER);
    expect(summary.threshold).toBeNull();
    expect(summary.low).toBeNull();
    expect(summary.demoQuantities).toBe(true);
    expect((await listStock(SUPPORT, { filter: "tous", q: null, page: 1 })).total).toBe(0);
  });
});

describe("console : affectation des commandes (D-046)", () => {
  async function freshOrder(): Promise<{ id: string; number: string; version: number }> {
    return withActor(asService, async (tx) => {
      const payload = {
        lines: [{ variant_id: order.variantId, quantity: 1 }],
        contact: { name: "[DÉMO] Client affectation", phone: "+221770000161" },
        delivery: { district: "Plateau", landmark: "Repère fictif" },
        payment_method: "cash_on_delivery",
      };
      const [row] = await tx<{ id: string }[]>`
        select (private.place_order(${tx.json(payload)}, ${`it-assign-${randomUUID()}`}, ${"d".repeat(64)}, true) ->> 'order_id') as id`;
      const [created] = await tx<{ order_number: string; version: number }[]>`
        select order_number, version from public.orders where id = ${row?.id ?? ""}::uuid`;
      return {
        id: row?.id ?? "",
        number: created?.order_number ?? "",
        version: created?.version ?? 1,
      };
    });
  }

  it("seuls les membres actifs avec orders.manage sont proposés ; lisible avec orders.read", async () => {
    const ids = (await listOrderAssignees(MANAGER)).map((a) => a.userId);
    expect(ids).toEqual(expect.arrayContaining([OWNER, MANAGER, OPERATOR]));
    expect(ids).not.toContain(SUPPORT);
    expect(ids).not.toContain(CATALOG);
    expect((await listOrderAssignees(SUPPORT)).length).toBeGreaterThan(0);
    await expect(listOrderAssignees(CATALOG)).rejects.toMatchObject({ code: "42501" });
  });

  it("affecte, filtre « mes commandes / non affectées », journalise, puis refuse une version périmée", async () => {
    const target = await freshOrder();
    const unassigned = await listAdminOrders(MANAGER, {
      queue: null,
      q: target.number,
      page: 1,
      assignee: "none",
    });
    expect(unassigned.rows.map((r) => r.id)).toEqual([target.id]);

    const result = await assignOrder(MANAGER, {
      orderId: target.id,
      assignee: OPERATOR,
      expectedVersion: target.version,
    });
    expect(result).toEqual({ ok: true, changed: true });

    const mine = await listAdminOrders(OPERATOR, {
      queue: null,
      q: target.number,
      page: 1,
      assignee: "me",
    });
    expect(mine.rows[0]?.assignedTo).toBe(OPERATOR);
    expect(
      (await listAdminOrders(MANAGER, { queue: null, q: target.number, page: 1, assignee: "me" }))
        .total,
    ).toBe(0);

    const detail = await getAdminOrder(MANAGER, target.number);
    expect(detail?.assignedTo).toBe(OPERATOR);
    expect(detail?.events.some((e) => e.axis === "assignment" && e.to === OPERATOR)).toBe(true);

    const stale = await assignOrder(MANAGER, {
      orderId: target.id,
      assignee: null,
      expectedVersion: target.version,
    });
    expect(stale).toMatchObject({ ok: false, reason: "version_conflict" });

    const dashboard = await getDashboardOrders(OPERATOR);
    expect(dashboard.assignment.mine).toBeGreaterThanOrEqual(1);
  });

  it("refuse le service client et un membre non éligible", async () => {
    const target = await freshOrder();
    expect(
      await assignOrder(SUPPORT, {
        orderId: target.id,
        assignee: SUPPORT,
        expectedVersion: target.version,
      }),
    ).toMatchObject({ ok: false, reason: "not_allowed" });
    expect(
      await assignOrder(MANAGER, {
        orderId: target.id,
        assignee: CATALOG,
        expectedVersion: target.version,
      }),
    ).toMatchObject({ ok: false, reason: "invalid_assignee" });
  });
});
