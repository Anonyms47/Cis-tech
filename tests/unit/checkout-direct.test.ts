import { describe, expect, it } from "vitest";

import { parseDirectParam } from "@/features/checkout/direct";

const ID = "6f1c0a2e-6a55-4d0e-9d0f-6a1c1b2a3c4d";

describe("paramètre d'achat immédiat", () => {
  it("accepte une variante et une quantité valides", () => {
    expect(parseDirectParam(`${ID}:3`)).toEqual({ variantId: ID, quantity: 3 });
    expect(parseDirectParam(ID)).toEqual({ variantId: ID, quantity: 1 });
    expect(parseDirectParam(`${ID.toUpperCase()}:1`)).toEqual({ variantId: ID, quantity: 1 });
  });

  it("refuse tout le reste", () => {
    for (const value of [
      undefined,
      ["a"],
      "",
      "pas-un-uuid:1",
      `${ID}:0`,
      `${ID}:21`,
      `${ID}:-1`,
      `${ID}:1.5`,
      `${ID}:1:2`,
      `${ID}:1`.padEnd(80, "0"),
    ]) {
      expect(parseDirectParam(value)).toBeNull();
    }
  });
});
