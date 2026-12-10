import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { productCreateSchema, productInfoSchema } from "@/features/catalog/admin-rules";
import {
  createProduct,
  getAdminProduct,
  listAdminProducts,
  listCategoryOptions,
  saveVariant,
  setProductStatus,
  setVariantCost,
  updateProduct,
} from "@/features/catalog/server/admin-catalog";
import { getProductBySlug } from "@/features/catalog/server/catalog";

// Comptes d'équipe FICTIFS chargés par scripts/db/dev-fixtures.sql.
const OWNER = "d0000000-0000-4000-8000-000000000001";
const CATALOG = "d0000000-0000-4000-8000-000000000003";
const SUPPORT = "d0000000-0000-4000-8000-000000000005";

function draft(name: string, extra: Partial<Record<string, string>> = {}) {
  return productCreateSchema.parse({
    name,
    categoryId: "",
    shortDescription: "",
    description: "",
    warrantyMonths: "",
    variantName: "",
    price: "15 000",
    sku: "",
    ...extra,
  });
}

describe("catalogue côté équipe (intégration, D-049)", () => {
  it("crée un brouillon fictif, le complète, le publie ; la boutique le marque fictif", async () => {
    const [category] = await listCategoryOptions(CATALOG);
    expect(category).toBeDefined();
    const name = `[DÉMO] Produit intégration ${randomUUID().slice(0, 8)}`;
    const created = await createProduct(CATALOG, draft(name));
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.isDemo).toBe(true);

    const product = await getAdminProduct(CATALOG, created.id, false);
    expect(product?.status).toBe("draft");
    expect(product?.variants).toHaveLength(1);
    expect(product?.variants[0]?.sku).toMatch(/^CT-\d{6}$/);
    // Sans margins.view : coût non visible (jamais présenté comme « inconnu »).
    expect(product?.variants[0]?.cost).toBeUndefined();

    const blocked = await setProductStatus(CATALOG, created.id, 1, "active");
    expect(blocked).toMatchObject({ ok: false, field: "categoryId" });

    const info = productInfoSchema.parse({
      name,
      categoryId: category?.id ?? "",
      shortDescription: "Accroche saisie par l'équipe.",
      description: "",
      warrantyMonths: "",
    });
    const updated = await updateProduct(CATALOG, created.id, 1, info);
    expect(updated).toEqual({ ok: true, version: 2 });

    // Verrou de version : une seconde fenêtre restée sur la version 1 est refusée.
    const stale = await updateProduct(CATALOG, created.id, 1, info);
    expect(stale).toMatchObject({ ok: false, conflict: true });

    const published = await setProductStatus(CATALOG, created.id, 2, "active");
    expect(published).toMatchObject({ ok: true, version: 3, changed: true });

    const slug = product?.slug ?? "";
    const storefront = await getProductBySlug(slug);
    expect(storefront?.isDemo).toBe(true);
    expect(storefront?.source).toBeNull();

    const listed = await listAdminProducts(CATALOG, {
      filter: "publies",
      categoryId: null,
      q: name,
      page: 1,
    });
    expect(listed.rows.map((r) => r.id)).toContain(created.id);
    expect(listed.rows.find((r) => r.id === created.id)).toMatchObject({
      isDemo: true,
      observed: false,
      activeVariants: 1,
      priceMin: 15000,
    });
  });

  it("variante et prix barré ; coût et marge réservés à la direction", async () => {
    const created = await createProduct(
      CATALOG,
      draft(`[DÉMO] Variantes ${randomUUID().slice(0, 8)}`),
    );
    if (!created.ok) throw new Error(created.message);

    const fake = await saveVariant(CATALOG, {
      productId: created.id,
      expectedVersion: 1,
      variantId: null,
      name: "Blanc",
      price: 10000,
      compareAt: 9000,
      sku: null,
      status: "active",
    });
    expect(fake).toMatchObject({ ok: false, field: "compareAt" });

    const added = await saveVariant(CATALOG, {
      productId: created.id,
      expectedVersion: 1,
      variantId: null,
      name: "Blanc",
      price: 10000,
      compareAt: 12000,
      sku: null,
      status: "active",
    });
    expect(added).toMatchObject({ ok: true, version: 2 });

    const asEditor = await getAdminProduct(CATALOG, created.id, false);
    const white = asEditor?.variants.find((v) => v.name === "Blanc");
    expect(white?.compareAt).toBe(12000);

    const refused = await setVariantCost(CATALOG, white?.id ?? "", 7000);
    expect(refused).toMatchObject({ ok: false });

    const cost = await setVariantCost(OWNER, white?.id ?? "", 7000);
    expect(cost).toEqual({ ok: true, cost: 7000 });
    const asOwner = await getAdminProduct(OWNER, created.id, true);
    const withCost = asOwner?.variants.find((v) => v.id === white?.id);
    expect(withCost).toMatchObject({ cost: 7000, costIsDemo: true });
    expect(asOwner?.variants.find((v) => v.id !== white?.id)?.cost).toBeNull();
  });

  it("le service client consulte mais ne crée pas", async () => {
    const refused = await createProduct(SUPPORT, draft("[DÉMO] Interdit"));
    expect(refused).toMatchObject({ ok: false });
    const listed = await listAdminProducts(SUPPORT, {
      filter: "tous",
      categoryId: null,
      q: null,
      page: 1,
    });
    expect(listed.total).toBeGreaterThan(0);
  });
});
