import { describe, expect, it } from "vitest";

import {
  matchShortcuts,
  normalizeForSearch,
  SEARCH_SHORTCUTS,
  searchQuerySchema,
  shortcutsFor,
} from "@/features/admin-search/rules";
import type { Permission } from "@/server/auth/permissions";

describe("recherche globale de la console — règles (D-050)", () => {
  it("normalise accents, casse et espaces", () => {
    expect(normalizeForSearch("  Créer   un PRODUIT ")).toBe("creer un produit");
  });

  it("valide le terme : 2 à 80 caractères après nettoyage", () => {
    expect(searchQuerySchema.safeParse(" a ").success).toBe(false);
    expect(searchQuerySchema.parse("  77  000 ")).toBe("77 000");
    expect(searchQuerySchema.safeParse("x".repeat(81)).success).toBe(false);
    expect(searchQuerySchema.safeParse(42).success).toBe(false);
  });

  it("chaque mot doit correspondre ; synonymes métier pris en compte", () => {
    const labels = (q: string) => matchShortcuts(SEARCH_SHORTCUTS, q).map((s) => s.key);
    expect(labels("creer")).toEqual(["catalog-new"]);
    expect(labels("commandes confirmer")).toEqual(["orders-confirm"]);
    expect(labels("inventaire")).toEqual(["stock"]);
    expect(labels("")).toHaveLength(SEARCH_SHORTCUTS.length);
    expect(labels("zzz")).toEqual([]);
    // Début de mot seulement : « air » n'est pas « inventaire ».
    expect(labels("air")).toEqual([]);
    expect(labels("vue d'ens")).toEqual(["overview"]);
  });

  it("raccourcis filtrés par permission : le service client n'a ni vente ni création", () => {
    const support = new Set<Permission>(["dashboard.view", "orders.read", "catalog.read"]);
    const keys = shortcutsFor(support).map((s) => s.key);
    expect(keys).toContain("orders");
    expect(keys).not.toContain("sale");
    expect(keys).not.toContain("catalog-new");
    expect(keys).not.toContain("stock");
    expect(shortcutsFor(new Set()).map((s) => s.key)).toEqual(["overview"]);
  });
});
