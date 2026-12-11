import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { productCreateSchema, productInfoSchema } from "@/features/catalog/admin-rules";
import {
  createProduct,
  getAdminProduct,
  listBrands,
  listCategoryOptions,
  saveBrand,
  setProductBrand,
  setProductStatus,
  setVariantBarcode,
  updateProduct,
} from "@/features/catalog/server/admin-catalog";
import { getProductBySlug } from "@/features/catalog/server/catalog";

// Comptes d'équipe FICTIFS chargés par scripts/db/dev-fixtures.sql.
const CATALOG = "d0000000-0000-4000-8000-000000000003";
const SUPPORT = "d0000000-0000-4000-8000-000000000005";

async function demoProduct() {
  const name = `[DÉMO] Marque intégration ${randomUUID().slice(0, 8)}`;
  const created = await createProduct(
    CATALOG,
    productCreateSchema.parse({
      name,
      categoryId: "",
      shortDescription: "",
      description: "",
      warrantyMonths: "",
      variantName: "",
      price: "9 000",
      sku: "",
    }),
  );
  if (!created.ok) throw new Error(created.message);
  return { id: created.id, name };
}

describe("marques (D-053)", () => {
  it("crée une marque fictive, l'associe ; la fiche publique l'affiche comme fictive", async () => {
    const brandName = `[DÉMO] Marque ${randomUUID().slice(0, 6)}`;
    const brand = await saveBrand(CATALOG, null, brandName, true);
    if (!brand.ok) throw new Error(brand.message);
    expect(brand.isDemo).toBe(true);
    expect(await saveBrand(CATALOG, null, brandName.toLowerCase(), true)).toMatchObject({
      ok: false,
      field: "name",
    });

    const product = await demoProduct();
    expect(await setProductBrand(CATALOG, product.id, 1, brand.id)).toEqual({
      ok: true,
      version: 2,
    });
    expect(await setProductBrand(CATALOG, product.id, 1, null)).toMatchObject({ conflict: true });

    // Publication : catégorie requise ; la fiche publique montre la marque, marquée fictive.
    const [category] = await listCategoryOptions(CATALOG);
    const info = productInfoSchema.parse({
      name: product.name,
      categoryId: category?.id ?? "",
      shortDescription: "",
      description: "",
      warrantyMonths: "",
    });
    await updateProduct(CATALOG, product.id, 2, info);
    await setProductStatus(CATALOG, product.id, 3, "active");
    const admin = await getAdminProduct(CATALOG, product.id, false);
    const pub = await getProductBySlug(admin?.slug ?? "");
    expect(pub?.brand).toEqual({ name: brandName, isDemo: true });

    // Marque désactivée : plus affichée en boutique, plus proposée à l'association.
    await saveBrand(CATALOG, brand.id, brandName, false);
    expect((await listBrands(CATALOG)).find((b) => b.id === brand.id)?.isActive).toBe(false);
  });

  it("service client : création refusée", async () => {
    expect(await saveBrand(SUPPORT, null, "Interdite", true)).toMatchObject({ ok: false });
  });
});

describe("codes-barres (D-053)", () => {
  it("GTIN vérifié, unicité, code interne généré, retrait", async () => {
    const product = await demoProduct();
    const admin = await getAdminProduct(CATALOG, product.id, false);
    const variantId = admin?.variants[0]?.id ?? "";
    const base = { productId: product.id, variantId, generate: false };

    expect(
      await setVariantBarcode(CATALOG, { ...base, expectedVersion: 1, barcode: "4006381333932" }),
    ).toMatchObject({ ok: false, field: "barcode" });

    const generated = await setVariantBarcode(CATALOG, {
      ...base,
      expectedVersion: 1,
      barcode: null,
      generate: true,
    });
    if (!generated.ok) throw new Error(generated.message);
    expect(generated.barcode).toMatch(/^20\d{11}$/);

    const other = await demoProduct();
    const otherAdmin = await getAdminProduct(CATALOG, other.id, false);
    expect(
      await setVariantBarcode(CATALOG, {
        productId: other.id,
        variantId: otherAdmin?.variants[0]?.id ?? "",
        expectedVersion: 1,
        barcode: generated.barcode,
        generate: false,
      }),
    ).toMatchObject({ ok: false, field: "barcode" });

    const cleared = await setVariantBarcode(CATALOG, {
      ...base,
      expectedVersion: generated.version,
      barcode: null,
    });
    expect(cleared).toMatchObject({ ok: true, barcode: null });
  });
});
