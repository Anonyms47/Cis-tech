import { describe, expect, it } from "vitest";

import { toXof } from "@/lib/commerce/money";
import { buildOrderMessage, type OrderMessageInput } from "@/features/messaging/order-message";

const base: OrderMessageInput = {
  orderNumber: "CT-2026-000042",
  lines: [
    {
      productName: "Power bank 20000 mAh",
      variantName: "Noir",
      quantity: 2,
      lineTotal: toXof(25000),
    },
    { productName: "Câble USB-C", variantName: "Standard", quantity: 1, lineTotal: toXof(3000) },
  ],
  subtotal: toXof(28000),
  deliveryFee: toXof(1500),
  deliveryFeeStatus: "known",
  total: toXof(29500),
  paymentMethod: "cash_on_delivery",
  firstName: "Awa",
  district: "Plateau",
};

describe("message de commande WhatsApp (IN-06)", () => {
  it("reprend la référence, les lignes et les montants enregistrés", () => {
    const text = buildOrderMessage(base);
    expect(text).toContain("Référence : CT-2026-000042");
    expect(text).toMatch(/• 2 × Power bank 20000 mAh \(Noir\) : 25\s000 F CFA/u);
    expect(text).toMatch(/• 1 × Câble USB-C : 3\s000 F CFA/u);
    expect(text).toMatch(/Livraison : 1\s500 F CFA/u);
    expect(text).toMatch(/\*Total : 29\s500 F CFA\*/u);
    expect(text).toContain("Paiement : Paiement à la livraison");
    expect(text).toContain("Quartier : Plateau");
  });

  it("n'affiche jamais de frais à zéro implicite ni de ligne vide", () => {
    const text = buildOrderMessage({
      ...base,
      deliveryFee: toXof(0),
      deliveryFeeStatus: "to_confirm",
      total: toXof(28000),
      firstName: undefined,
      district: null,
    });
    expect(text).toContain("Livraison : à confirmer");
    expect(text).not.toContain("Réduction");
    expect(text).not.toContain("Nom :");
    expect(text).not.toContain("Point de repère");
  });
});
