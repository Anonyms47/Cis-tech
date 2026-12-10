import { describe, expect, it } from "vitest";

import { paidIsForced, quickSaleSchema } from "@/features/quick-sale/rules";

const base = {
  lines: [{ variantId: "0b8a4c52-1f0e-4f39-9d3e-0a7c1e2b3c4d", quantity: 2 }],
  expectedSubtotal: 10000,
  channel: "physical",
  payment: "cash",
  handover: "immediate",
  paid: true,
  contactName: "[DÉMO] Client",
  contactPhone: "77 000 01 99",
  zoneId: null,
  idempotencyKey: "abcdefghijklmnop1234",
};

const errorsOf = (input: unknown) => {
  const result = quickSaleSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((i) => String(i.path[0]));
};

describe("vente rapide — règles", () => {
  it("accepte une remise immédiate payée en espèces", () => {
    expect(errorsOf(base)).toEqual([]);
  });

  it("remise immédiate : paiement à la livraison ou paiement non reçu refusés", () => {
    expect(errorsOf({ ...base, payment: "cash_on_delivery" })).toContain("payment");
    expect(errorsOf({ ...base, paid: false })).toContain("paid");
  });

  it("à livrer : zone obligatoire, paiement à la livraison jamais déclaré encaissé", () => {
    const delivery = { ...base, handover: "delivery", payment: "cash_on_delivery", paid: false };
    expect(errorsOf(delivery)).toEqual(["zoneId"]);
    expect(
      errorsOf({ ...delivery, zoneId: "1c3e7a20-5b6d-4e8f-9a0b-1c2d3e4f5a6b", paid: true }),
    ).toEqual(["paid"]);
  });

  it("refuse panier vide, doublon, quantité hors bornes, téléphone étranger, canal inconnu", () => {
    expect(errorsOf({ ...base, lines: [] })).toContain("lines");
    expect(errorsOf({ ...base, lines: [base.lines[0], base.lines[0]] })).toContain("lines");
    expect(errorsOf({ ...base, lines: [{ ...base.lines[0], quantity: 21 }] })).toContain("lines");
    expect(errorsOf({ ...base, contactPhone: "+33 6 12 34 56 78" })).toContain("contactPhone");
    expect(errorsOf({ ...base, channel: "fax" })).toContain("channel");
    expect(errorsOf({ ...base, idempotencyKey: "court" })).toContain("idempotencyKey");
  });

  it("le paiement reçu est imposé selon la remise et le mode", () => {
    expect(paidIsForced("immediate", "cash")).toBe(true);
    expect(paidIsForced("delivery", "cash_on_delivery")).toBe(false);
    expect(paidIsForced("delivery", "wave")).toBeNull();
  });
});
