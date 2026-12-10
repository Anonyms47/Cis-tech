import { describe, expect, it } from "vitest";

import type { ProductVariant } from "@/features/catalog/types";
import { findVariant, isCombinationAvailable, optionAxes } from "@/features/catalog/variants";
import { toXof } from "@/lib/commerce/money";

const v = (id: string, options: Record<string, string>): ProductVariant => ({
  id,
  sku: id.toUpperCase(),
  name: Object.values(options).join(" · "),
  options,
  price: toXof(5000),
  compareAt: undefined,
  isDefault: id === "a",
  availability: { state: "unknown", simulated: false },
});

const variants = [
  v("a", { couleur: "Noir", modele: "AirPods 3" }),
  v("b", { couleur: "Rose", modele: "AirPods 3" }),
  v("c", { couleur: "Noir", modele: "AirPods Pro 2" }),
];

describe("options de variantes", () => {
  it("déduit les axes réellement variables", () => {
    expect(optionAxes(variants)).toEqual([
      { key: "couleur", label: "Couleur", values: ["Noir", "Rose"] },
      { key: "modele", label: "Modèle", values: ["AirPods 3", "AirPods Pro 2"] },
    ]);
    expect(optionAxes([v("x", {})])).toEqual([]);
  });

  it("ne propose que les combinaisons existantes", () => {
    expect(findVariant(variants, { couleur: "Rose", modele: "AirPods 3" })?.id).toBe("b");
    expect(findVariant(variants, { couleur: "Rose", modele: "AirPods Pro 2" })).toBeUndefined();
    expect(isCombinationAvailable(variants, { couleur: "Rose" }, "modele", "AirPods Pro 2")).toBe(
      false,
    );
    expect(isCombinationAvailable(variants, { couleur: "Noir" }, "modele", "AirPods Pro 2")).toBe(
      true,
    );
  });
});
