import { describe, expect, it } from "vitest";

import { catalogHref, parseCatalogParams } from "@/features/catalog/query-params";

describe("paramètres d'URL de la boutique", () => {
  it("analyse des filtres valides", () => {
    expect(
      parseCatalogParams({
        q: " airpods ",
        univers: "audio",
        min: "1000",
        max: "9000",
        tri: "prix-croissant",
        page: "2",
      }),
    ).toEqual({
      q: "airpods",
      universe: "audio",
      category: undefined,
      minPrice: 1000,
      maxPrice: 9000,
      sort: "prix-croissant",
      page: 2,
    });
  });

  it("ignore les valeurs invalides ou hostiles", () => {
    const parsed = parseCatalogParams({
      univers: "<script>",
      categorie: "../../etc",
      min: "-5",
      max: "abc",
      tri: "drop table",
      page: "0",
    });
    expect(parsed).toMatchObject({
      universe: undefined,
      category: undefined,
      minPrice: undefined,
      maxPrice: undefined,
      sort: undefined,
      page: 1,
    });
  });

  it("remet un budget inversé dans l'ordre et tronque une recherche trop longue", () => {
    const parsed = parseCatalogParams({ min: "9000", max: "1000", q: "x".repeat(200) });
    expect(parsed).toMatchObject({ minPrice: 1000, maxPrice: 9000 });
    expect(parsed.q).toHaveLength(80);
  });

  it("construit des URL partageables sans valeurs vides", () => {
    expect(catalogHref({})).toBe("/boutique");
    expect(catalogHref({ q: "type c", universe: "energie", page: 1 }, { sort: "nom" })).toBe(
      "/boutique?q=type+c&univers=energie&tri=nom",
    );
    expect(catalogHref({ page: 3 })).toBe("/boutique?page=3");
  });
});
