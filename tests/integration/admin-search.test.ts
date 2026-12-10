import { randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import { globalSearch } from "@/features/admin-search/server/search";
import type { Permission } from "@/server/auth/permissions";
import type { StaffSession } from "@/server/auth/staff";
import { asService, withActor } from "@/server/db/client";

// Comptes d'équipe FICTIFS chargés par scripts/db/dev-fixtures.sql.
const MANAGER = "d0000000-0000-4000-8000-000000000002";
const CATALOG = "d0000000-0000-4000-8000-000000000003";

function session(userId: string, permissions: Permission[]): StaffSession {
  return {
    userId,
    roleCode: "test",
    roleLabel: "Test",
    displayName: "Test",
    permissions: new Set(permissions),
    source: "demo",
  };
}

let orderNumber = "";

// Commande FICTIVE créée par le moteur de commande (aucune donnée réelle).
beforeAll(async () => {
  orderNumber = await withActor(asService, async (tx) => {
    const [variant] = await tx<{ id: string }[]>`
      select v.id from public.product_variants v
      join public.inventory_levels il on il.variant_id = v.id
      join public.products p on p.id = v.product_id
      where p.status = 'active' and il.available >= 1 order by v.sku limit 1`;
    if (!variant) throw new Error("aucun stock de test");
    const payload = {
      lines: [{ variant_id: variant.id, quantity: 1 }],
      contact: { name: "[DÉMO] Client recherche globale", phone: "+221770000171" },
      delivery: { district: "Plateau", landmark: "Repère fictif" },
      payment_method: "cash_on_delivery",
    };
    // Deux requêtes : la commande insérée par place_order n'est pas visible dans la même instruction.
    const [placed] = await tx<{ id: string }[]>`
      select (private.place_order(${tx.json(payload)}, ${`it-search-${randomUUID()}`}, ${"e".repeat(64)}, true) ->> 'order_id') as id`;
    const [row] = await tx<{ number: string }[]>`
      select order_number as number from public.orders where id = ${placed?.id ?? ""}::uuid`;
    if (!row) throw new Error("commande de test non créée");
    return row.number;
  });
});

const keys = (groups: { key: string }[]) => groups.map((g) => g.key);

describe("recherche globale de la console (intégration, D-050)", () => {
  it("trouve une commande par référence et par chiffres du téléphone", async () => {
    const manager = session(MANAGER, ["orders.read", "catalog.read"]);
    const byNumber = await globalSearch(manager, orderNumber);
    const orders = byNumber.find((g) => g.key === "orders");
    expect(orders?.hits[0]?.href).toBe(`/admin/commandes/${orderNumber}`);
    expect(orders?.hits[0]?.detail).toContain("[DÉMO]");

    const byPhone = await globalSearch(manager, "77 000 01 71");
    expect(byPhone.find((g) => g.key === "orders")?.hits[0]?.title).toBe(
      `${orderNumber} · [DÉMO] Client recherche globale`,
    );
  });

  it("trouve un produit par nom, archives comprises, avec lien vers sa fiche", async () => {
    const groups = await globalSearch(session(MANAGER, ["catalog.read"]), "airpods");
    const products = groups.find((g) => g.key === "products");
    expect(products?.hits.length).toBeGreaterThan(0);
    expect(products?.hits.length).toBeLessThanOrEqual(5);
    expect(products?.hits[0]?.href).toMatch(/^\/admin\/catalogue\/[0-9a-f-]{36}$/);
  });

  it("sans permission de lecture, le groupe n'est même pas interrogé", async () => {
    const groups = await globalSearch(session(MANAGER, ["catalog.read"]), orderNumber);
    expect(keys(groups)).not.toContain("orders");
  });

  it("session falsifiée (orders.read prétendu) : la base ne rend aucune commande", async () => {
    // Le rôle catalogue n'a pas orders.read EN BASE : RLS reste la barrière finale.
    const forged = session(CATALOG, ["orders.read"]);
    expect(await globalSearch(forged, orderNumber)).toEqual([]);
  });
});
