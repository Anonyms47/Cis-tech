import { describe, expect, it } from "vitest";

import {
  costSchema,
  parseCatalogFilter,
  parseXofInput,
  productCreateSchema,
  productInfoSchema,
  publicationChecklist,
  variantMargin,
  variantSchema,
} from "@/features/catalog/admin-rules";

const CATEGORY = "3f1c2a4e-8b7d-4c6a-9e2f-1a2b3c4d5e6f";

describe("saisie des montants en F CFA", () => {
  it("accepte les écritures courantes", () => {
    expect(parseXofInput("12500")).toBe(12500);
    expect(parseXofInput("12 500")).toBe(12500);
    expect(parseXofInput("12 500")).toBe(12500);
    expect(parseXofInput("12 500 FCFA")).toBe(12500);
  });

  it("refuse décimales, négatifs et texte", () => {
    expect(parseXofInput("12,5")).toBeNull();
    expect(parseXofInput("12.5")).toBeNull();
    expect(parseXofInput("12.500")).toBeNull();
    expect(parseXofInput("-100")).toBeNull();
    expect(parseXofInput("douze")).toBeNull();
    expect(parseXofInput("")).toBeNull();
    expect(parseXofInput("12345678901")).toBeNull();
  });
});

describe("création d'un produit", () => {
  const base = {
    name: "  Casque test  ",
    categoryId: "",
    shortDescription: "",
    description: "",
    warrantyMonths: "",
    variantName: "",
    price: "15 000",
    sku: "ct-test.1",
  };

  it("nettoie et convertit les champs", () => {
    const parsed = productCreateSchema.parse(base);
    expect(parsed).toEqual({
      name: "Casque test",
      categoryId: null,
      shortDescription: null,
      description: null,
      warrantyMonths: null,
      variantName: null,
      price: 15000,
      sku: "CT-TEST.1",
    });
  });

  it("signale chaque champ invalide", () => {
    const result = productCreateSchema.safeParse({
      ...base,
      name: " ",
      price: "0",
      sku: "é!",
      categoryId: "pas-un-uuid",
      warrantyMonths: "200",
    });
    expect(result.success).toBe(false);
    const fields = result.success ? [] : result.error.issues.map((i) => String(i.path[0]));
    expect(fields).toEqual(
      expect.arrayContaining(["name", "price", "sku", "categoryId", "warrantyMonths"]),
    );
  });

  it("garde une garantie inconnue (vide) distincte de zéro", () => {
    expect(productInfoSchema.parse({ ...base, warrantyMonths: "" }).warrantyMonths).toBeNull();
    expect(productInfoSchema.parse({ ...base, warrantyMonths: "0" }).warrantyMonths).toBe(0);
    expect(productInfoSchema.parse({ ...base, categoryId: CATEGORY }).categoryId).toBe(CATEGORY);
  });
});

describe("variantes", () => {
  const base = { name: "Noir", price: "10000", compareAt: "", sku: "", status: "active" };

  it("accepte un prix barré réel et supérieur", () => {
    expect(variantSchema.parse({ ...base, compareAt: "12000" }).compareAt).toBe(12000);
    expect(variantSchema.parse(base).compareAt).toBeNull();
  });

  it("refuse une fausse promotion", () => {
    const equal = variantSchema.safeParse({ ...base, compareAt: "10000" });
    expect(equal.success).toBe(false);
    expect(equal.success ? null : equal.error.issues[0]?.path).toEqual(["compareAt"]);
    expect(variantSchema.safeParse({ ...base, compareAt: "9000" }).success).toBe(false);
  });

  it("n'accepte que les statuts actif et archivé", () => {
    expect(variantSchema.safeParse({ ...base, status: "draft" }).success).toBe(false);
  });
});

describe("coût et marge", () => {
  it("un coût vide signifie inconnu", () => {
    expect(costSchema.parse({ cost: "" }).cost).toBeNull();
    expect(costSchema.parse({ cost: "8 000" }).cost).toBe(8000);
    expect(costSchema.safeParse({ cost: "-1" }).success).toBe(false);
  });

  it("calcule la marge en entiers, sans inventer un coût", () => {
    expect(variantMargin(10000, null)).toBeNull();
    expect(variantMargin(10000, 7000)).toEqual({ amount: 3000, percent: 30 });
    expect(variantMargin(3000, 2000)).toEqual({ amount: 1000, percent: 33.3 });
    expect(variantMargin(5000, 6000)).toEqual({ amount: -1000, percent: -20 });
  });
});

describe("liste et publication", () => {
  it("retombe sur « en cours » pour un filtre inconnu", () => {
    expect(parseCatalogFilter("publies")).toBe("publies");
    expect(parseCatalogFilter("x")).toBe("tous");
    expect(parseCatalogFilter(undefined)).toBe("tous");
  });

  it("bloque la publication sans catégorie ni variante, recommande photo et description", () => {
    const items = publicationChecklist({
      hasCategory: false,
      activeVariants: 0,
      imageCount: 0,
      hasDescription: false,
    });
    expect(items.filter((i) => i.blocking && !i.ok).map((i) => i.key)).toEqual([
      "category",
      "variant",
    ]);
    expect(items.filter((i) => !i.blocking).map((i) => i.key)).toEqual(["image", "description"]);
  });
});
