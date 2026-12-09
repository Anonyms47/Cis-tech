import { describe, expect, it } from "vitest";

import {
  getCategoryTree,
  getCollection,
  getProductBySlug,
  listCollections,
  listProducts,
} from "@/features/catalog/server/catalog";
import { CATALOG_PAGE_SIZE } from "@/features/catalog/types";

describe("catalogue public (rôle anon, RLS)", () => {
  it("liste uniquement des produits publiés, paginés", async () => {
    const first = await listProducts({});
    expect(first.total).toBeGreaterThanOrEqual(40);
    expect(first.items).toHaveLength(Math.min(CATALOG_PAGE_SIZE, first.total));
    expect(first.items.map((p) => p.slug)).not.toContain("brouillon-test");
    const second = await listProducts({ page: 2 });
    const overlap = second.items.filter((p) => first.items.some((f) => f.id === p.id));
    expect(overlap).toHaveLength(0);
  });

  it("trie par prix sans calcul flottant", async () => {
    const { items } = await listProducts({ sort: "prix-croissant" });
    const prices = items.map((p) => p.priceMin);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    expect(prices.every(Number.isInteger)).toBe(true);
  });

  it("recherche tolérante et filtre budget", async () => {
    const powerbank = await listProducts({ q: "powerbank" });
    expect(powerbank.items.some((p) => /power bank/i.test(p.name))).toBe(true);
    const cheap = await listProducts({ maxPrice: 5000 });
    expect(cheap.total).toBeGreaterThan(0);
    expect(cheap.items.every((p) => p.priceMin <= 5000)).toBe(true);
    const none = await listProducts({ q: "zzqxw introuvable" });
    expect(none).toMatchObject({ total: 0, items: [] });
  });

  it("filtre par univers", async () => {
    const audio = await listProducts({ universe: "audio" });
    expect(audio.total).toBeGreaterThan(0);
    expect(audio.items.every((p) => p.universeSlug === "audio")).toBe(true);
  });

  it("expose l'arborescence univers → catégories avec des comptes réels", async () => {
    const tree = await getCategoryTree();
    expect(tree.map((u) => u.slug)).toEqual(
      expect.arrayContaining(["audio", "energie", "eclairage", "accessoires", "coques"]),
    );
    for (const universe of tree) {
      const sum = universe.children.reduce((n, c) => n + c.productCount, 0);
      expect(sum).toBe(universe.productCount);
    }
  });

  it("fiche produit : variantes, images, provenance, disponibilité simulée signalée", async () => {
    const product = await getProductBySlug("airpods-4eme-generation");
    expect(product).not.toBeNull();
    expect(product?.source?.url).toMatch(/^https:\/\/www\.cis-tech\.store\//);
    expect(product?.variants.length).toBeGreaterThan(0);
    expect(product?.images[0]?.src).toMatch(/^\/images\/catalog\/[0-9a-f]{16}\.(jpg|png|webp)$/);
    expect(product?.warrantyMonths).toBeNull();
    for (const v of product?.variants ?? []) {
      if (v.availability.state !== "unknown") expect(v.availability.simulated).toBe(true);
    }
    expect(await getProductBySlug("brouillon-test")).toBeNull();
    expect(await getProductBySlug("n-existe-pas")).toBeNull();
  });

  it("collections publiées avec produits", async () => {
    const collections = await listCollections();
    expect(collections.length).toBeGreaterThan(0);
    const first = collections[0];
    const detail = first ? await getCollection(first.slug) : null;
    expect(detail?.products.length).toBe(first?.productCount);
  });
});
