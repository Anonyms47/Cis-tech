import { describe, expect, it } from "vitest";

import type { ProductCard } from "@/features/catalog/types";
import { budgetPresets, recommend } from "@/features/finder/engine";
import { toXof } from "@/lib/commerce/money";

function card(name: string, price: number, extra: Partial<ProductCard> = {}): ProductCard {
  return {
    id: name,
    slug: name.toLowerCase().replace(/\s+/g, "-"),
    name,
    categoryName: "Casques",
    categorySlug: "casques",
    universeSlug: "audio",
    priceMin: toXof(price),
    priceMax: toXof(price),
    variantCount: 1,
    defaultVariantId: `${name}-v`,
    image: null,
    availability: { state: "in_stock", simulated: true },
    isDemo: false,
    ...extra,
  };
}

const POOL = [
  card("A", 3000, { categoryName: "AirPods", categorySlug: "airpods" }),
  card("B", 6000),
  card("C", 9000),
  card("D", 15000),
  card("E", 25000),
  card("Rupture", 2000, { availability: { state: "out_of_stock", simulated: true } }),
];

describe("CIS Finder (déterministe)", () => {
  it("petit prix : les moins chers dans le budget, jamais en rupture", () => {
    const { picks } = recommend(POOL, { need: "audio", budget: toXof(10000), priority: "prix" });
    expect(picks.map((p) => p.product.name)).toEqual(["A", "B", "C"]);
    expect(picks[0]?.reasons).toContain("Le prix le plus bas de la sélection.");
  });

  it("haut de gamme : le haut de la gamme sans dépasser le budget", () => {
    const { picks, overBudget } = recommend(POOL, {
      need: "audio",
      budget: toXof(16000),
      priority: "haut-de-gamme",
    });
    expect(picks.map((p) => p.product.name)).toEqual(["D", "A", "C"]);
    expect(picks.every((p) => p.product.priceMin <= 16000)).toBe(true);
    expect(overBudget).toEqual([]);
  });

  it("équilibre : autour du prix médian", () => {
    const { picks } = recommend(POOL, { need: "audio", budget: null, priority: "equilibre" });
    expect(picks[0]?.product.name).toBe("C");
  });

  it("budget trop bas : hors-budget proposés à part, signalés comme tels", () => {
    const { picks, overBudget } = recommend(POOL, {
      need: "audio",
      budget: toXof(4000),
      priority: "prix",
    });
    expect(picks.map((p) => p.product.name)).toEqual(["A"]);
    expect(overBudget.map((p) => p.product.name)).toEqual(["B", "C"]);
    expect(overBudget[0]?.reasons[0]).toMatch(/^Au-dessus de ton budget/);
  });

  it("ne recommande jamais un produit fictif créé dans la console", () => {
    const fictif = card("Casque fictif", 1000, { isDemo: true });
    const { picks, overBudget, candidateCount } = recommend([...POOL, fictif], {
      need: "audio",
      budget: null,
      priority: "prix",
    });
    expect([...picks, ...overBudget].map((p) => p.product.name)).not.toContain("Casque fictif");
    expect(candidateCount).toBe(
      recommend(POOL, { need: "audio", budget: null, priority: "prix" }).candidateCount,
    );
  });

  it("cite la compatibilité comme déclaration du vendeur, sans l'inventer", () => {
    const { picks } = recommend([card("Coque", 3000)], {
      need: "coques",
      budget: null,
      priority: "prix",
      deviceName: "AirPods Pro 2",
    });
    expect(picks[0]?.reasons.join(" ")).toContain(
      "AirPods Pro 2 sur le site officiel (déclaration du vendeur)",
    );
  });

  it("paliers de budget issus des prix réels", () => {
    expect(budgetPresets(POOL)).toEqual([6000, 9000]);
    expect(budgetPresets([])).toEqual([]);
  });
});
