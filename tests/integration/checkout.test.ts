import { randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import { quoteLines } from "@/features/cart/server/quote";
import { getProductBySlug, listProducts } from "@/features/catalog/server/catalog";
import { listDeliveryZones } from "@/features/checkout/server/delivery";
import { placeGuestOrder } from "@/features/checkout/server/place-order";
import { getTrackedOrder } from "@/features/checkout/server/tracking";
import type { CheckoutInput } from "@/features/checkout/schema";
import { asService, withActor } from "@/server/db/client";

let variantA: { id: string; price: number };
let variantB: { id: string; price: number };
let zoneId: string;

function order(overrides: Partial<CheckoutInput> = {}): CheckoutInput {
  return {
    idempotencyKey: randomUUID(),
    lines: [
      { variantId: variantA.id, quantity: 2 },
      { variantId: variantB.id, quantity: 1 },
    ],
    expectedSubtotal: variantA.price * 2 + variantB.price,
    contact: { name: "[DÉMO] Awa Test", phone: "77 000 00 01", email: "" },
    delivery: { zoneId, district: "Plateau", landmark: "[DÉMO] Repère fictif", instructions: "" },
    paymentMethod: "cash_on_delivery",
    note: "",
    mode: "cart",
    ...overrides,
  };
}

beforeAll(async () => {
  const { items } = await listProducts({ sort: "prix-croissant" });
  const [first, second] = await Promise.all(
    items.slice(0, 2).map((card) => getProductBySlug(card.slug)),
  );
  if (!first?.variants[0] || !second?.variants[0]) throw new Error("catalogue de test vide");
  variantA = { id: first.variants[0].id, price: first.variants[0].price };
  variantB = { id: second.variants[0].id, price: second.variants[0].price };
  const zones = await listDeliveryZones();
  zoneId = zones[0]?.id ?? "";
});

describe("chiffrage du panier (anon)", () => {
  it("relit les prix en base et signale les variantes introuvables", async () => {
    const ghost = randomUUID();
    const quote = await quoteLines([
      { variantId: variantA.id, quantity: 3 },
      { variantId: ghost, quantity: 1 },
    ]);
    expect(quote.lines).toHaveLength(1);
    expect(quote.lines[0]).toMatchObject({
      unitPrice: variantA.price,
      lineTotal: variantA.price * 3,
    });
    expect(quote.missing).toEqual([ghost]);
    expect(quote.subtotal).toBe(variantA.price * 3);
  });
});

describe("zones de livraison", () => {
  it("liste les zones actives, identifiées comme fictives", async () => {
    const zones = await listDeliveryZones();
    expect(zones.length).toBeGreaterThan(0);
    expect(zones.every((z) => z.isDemo && z.name.startsWith("[DÉMO]"))).toBe(true);
  });
});

describe("commande invitée (moteur private.place_order)", () => {
  it("crée une commande fictive, prix figés en base, suivie par jeton", async () => {
    const input = order();
    const result = await placeGuestOrder(input);
    expect(result).toMatchObject({ ok: true, replayed: false });
    if (!result.ok) return;
    expect(result.orderNumber).toMatch(/^CT-\d{4}-\d{6}$/);

    const tracked = await getTrackedOrder(result.orderNumber, result.token);
    expect(tracked).not.toBeNull();
    expect(tracked).toMatchObject({
      isDemo: true,
      commercial: "request",
      firstName: "[DÉMO]",
      subtotal: input.expectedSubtotal,
      district: "Plateau",
    });
    expect(tracked?.maskedPhone).toBe("•• ••• 00 01");
    expect(tracked?.lines).toHaveLength(2);

    const [row] = await withActor(
      asService,
      (tx) =>
        tx<{ is_demo: boolean; contact_phone: string }[]>`
        select is_demo, contact_phone from public.orders where order_number = ${result.orderNumber}`,
    );
    expect(row).toEqual({ is_demo: true, contact_phone: "+221770000001" });
  });

  it("rejoue la même commande pour la même clé et refuse un contenu modifié", async () => {
    const input = order();
    const first = await placeGuestOrder(input);
    const replay = await placeGuestOrder(input);
    expect(first.ok && replay.ok).toBe(true);
    if (!first.ok || !replay.ok) return;
    expect(replay).toMatchObject({ replayed: true, orderNumber: first.orderNumber });

    const changed = await placeGuestOrder({
      ...input,
      lines: [{ variantId: variantA.id, quantity: 1 }],
      expectedSubtotal: variantA.price,
    });
    expect(changed).toMatchObject({ ok: false, reason: "payload_changed" });
  });

  it("refuse un sous-total qui ne correspond plus aux prix en base", async () => {
    const result = await placeGuestOrder(order({ expectedSubtotal: 1 }));
    expect(result).toMatchObject({ ok: false, reason: "price_changed" });
  });

  it("refuse une variante inconnue et une zone inconnue", async () => {
    const unknownVariant = await placeGuestOrder(
      order({ lines: [{ variantId: randomUUID(), quantity: 1 }], expectedSubtotal: 1000 }),
    );
    expect(unknownVariant).toMatchObject({ ok: false, reason: "unavailable" });
    const base = order();
    const unknownZone = await placeGuestOrder({
      ...base,
      delivery: { ...base.delivery, zoneId: randomUUID() },
    });
    expect(unknownZone).toMatchObject({ ok: false, reason: "zone_unavailable" });
  });

  it("valide les coordonnées côté serveur (numéro sénégalais, repère, doublons)", async () => {
    const base = order();
    const result = await placeGuestOrder({
      ...base,
      contact: { name: "A", phone: "+33 6 12 34 56 78" },
      delivery: { ...base.delivery, landmark: "" },
      lines: [
        { variantId: variantA.id, quantity: 1 },
        { variantId: variantA.id, quantity: 1 },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("validation");
    expect(Object.keys(result.fieldErrors ?? {}).sort()).toEqual(
      ["contact.name", "contact.phone", "delivery.landmark", "lines"].sort(),
    );
  });

  it("ne révèle rien sans le bon jeton", async () => {
    const result = await placeGuestOrder(order());
    if (!result.ok) throw new Error("commande attendue");
    const other = await placeGuestOrder(order());
    if (!other.ok) throw new Error("commande attendue");
    expect(await getTrackedOrder(result.orderNumber, other.token)).toBeNull();
    expect(await getTrackedOrder(result.orderNumber, "x".repeat(43))).toBeNull();
    expect(await getTrackedOrder("CT-2026-999999", result.token)).toBeNull();
    expect(await getTrackedOrder("'; drop table orders; --", result.token)).toBeNull();
  });
});
