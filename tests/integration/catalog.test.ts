import { describe, expect, it } from "vitest";

import {
  getCategoryTree,
  getCollection,
  getProductBySlug,
  listCollections,
  listDeviceModels,
  listProducts,
  listProductsBySlugs,
  listProductsForDevice,
  recordSearchMiss,
} from "@/features/catalog/server/catalog";
import { CATALOG_PAGE_SIZE } from "@/features/catalog/types";
import { asService, asVisitor, withActor } from "@/server/db/client";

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

describe("favoris et compatibilités (rôle anon)", () => {
  it("relit les favoris dans l'ordre demandé et ignore les slugs inconnus ou non publiés", async () => {
    const { items } = await listProducts({});
    const [a, b] = items;
    if (!a || !b) throw new Error("catalogue vide");
    const cards = await listProductsBySlugs([b.slug, "inconnu", "brouillon-test", a.slug]);
    expect(cards.map((c) => c.slug)).toEqual([b.slug, a.slug]);
  });

  it("ne liste que des appareils ayant des compatibilités déclarées", async () => {
    const devices = await listDeviceModels();
    expect(devices.length).toBeGreaterThan(0);
    for (const device of devices) {
      const products = await listProductsForDevice(device.slug);
      expect(products).toHaveLength(device.productCount);
    }
  });
});

describe("journal des recherches sans résultat (D-042)", () => {
  it("est alimenté par le serveur et reste fermé au visiteur", async () => {
    // Sans chiffres : une suite de 7 chiffres ou plus est écartée comme un possible téléphone.
    const term = `zz terme test ${Math.random()
      .toString(36)
      .replace(/[^a-z]/g, "")}`;
    await recordSearchMiss(term);
    const [row] = await withActor(
      asService,
      (tx) => tx<{ occurrences: number }[]>`
        select occurrences from public.search_misses where term = ${term}`,
    );
    expect(row?.occurrences).toBe(1);

    await expect(
      withActor(asVisitor, (tx) => tx`select public.record_search_miss(${term})`),
    ).rejects.toMatchObject({ code: "42501" });

    await withActor(asService, (tx) => tx`delete from public.search_misses where term = ${term}`);
  });
});
