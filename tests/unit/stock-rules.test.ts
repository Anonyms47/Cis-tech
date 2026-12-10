import { describe, expect, it } from "vitest";

import { adjustStockSchema, parseStockFilter, signedDelta } from "@/features/inventory/stock-rules";

const base = {
  variantId: "3f1e2d4c-5b6a-4789-8abc-def012345678",
  direction: "in",
  quantity: "4",
  reason: "purchase_receipt",
  note: "Réception fournisseur",
  idempotencyKey: "0123456789abcdef",
};

describe("règles d'ajustement du stock", () => {
  it("accepte une réception et calcule le delta signé", () => {
    const parsed = adjustStockSchema.parse(base);
    expect(signedDelta(parsed)).toBe(4);
    expect(signedDelta({ direction: "out", quantity: 3 })).toBe(-3);
  });

  it("refuse un sens incohérent avec le motif", () => {
    expect(adjustStockSchema.safeParse({ ...base, direction: "out" }).success).toBe(false);
    expect(adjustStockSchema.safeParse({ ...base, reason: "damage" }).success).toBe(false);
    expect(
      adjustStockSchema.safeParse({ ...base, reason: "correction", direction: "out" }).success,
    ).toBe(true);
  });

  it("refuse quantité nulle, décimale, motif vide et motifs du moteur", () => {
    expect(adjustStockSchema.safeParse({ ...base, quantity: "0" }).success).toBe(false);
    expect(adjustStockSchema.safeParse({ ...base, quantity: "1.5" }).success).toBe(false);
    expect(adjustStockSchema.safeParse({ ...base, note: "  " }).success).toBe(false);
    expect(adjustStockSchema.safeParse({ ...base, reason: "reservation" }).success).toBe(false);
  });

  it("filtre inconnu → tout", () => {
    expect(parseStockFilter("ruptures")).toBe("ruptures");
    expect(parseStockFilter("<script>")).toBe("tous");
  });
});
