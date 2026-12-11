import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { productCreateSchema, productInfoSchema } from "@/features/catalog/admin-rules";
import {
  catalogEditsAreDemo,
  createProduct,
  getAdminProduct,
  listCategoryOptions,
  listDevices,
  listProductCompatibility,
  saveDevice,
  setCompatibility,
  setProductStatus,
  updateProduct,
} from "@/features/catalog/server/admin-catalog";
import {
  getProductBySlug,
  listDeviceModels,
  listProductsForDevice,
} from "@/features/catalog/server/catalog";

// Comptes d'équipe FICTIFS chargés par scripts/db/dev-fixtures.sql.
const CATALOG = "d0000000-0000-4000-8000-000000000003";
const SUPPORT = "d0000000-0000-4000-8000-000000000005";

/** Produit fictif publié (catégorie requise pour publier). */
async function publishedDemoProduct() {
  const name = `[DÉMO] Compatibilité intégration ${randomUUID().slice(0, 8)}`;
  const created = await createProduct(
    CATALOG,
    productCreateSchema.parse({
      name,
      categoryId: "",
      shortDescription: "",
      description: "",
      warrantyMonths: "",
      variantName: "",
      price: "7 000",
      sku: "",
    }),
  );
  if (!created.ok) throw new Error(created.message);
  const [category] = await listCategoryOptions(CATALOG);
  await updateProduct(
    CATALOG,
    created.id,
    1,
    productInfoSchema.parse({
      name,
      categoryId: category?.id ?? "",
      shortDescription: "",
      description: "",
      warrantyMonths: "",
    }),
  );
  await setProductStatus(CATALOG, created.id, 2, "active");
  const admin = await getAdminProduct(CATALOG, created.id, false);
  if (!admin) throw new Error("produit introuvable");
  return admin;
}

describe("compatibilité appareils (D-054)", () => {
  it("vérification fictive : visible et signalée sur la fiche, jamais utilisée par le Finder", async () => {
    expect(await catalogEditsAreDemo(CATALOG)).toBe(true);
    const product = await publishedDemoProduct();
    const device = (await listDevices(CATALOG)).find((d) => d.slug === "airpods-4");
    if (!device) throw new Error("modèle relevé attendu");

    expect(
      await setCompatibility(CATALOG, {
        productId: product.id,
        expectedVersion: product.version,
        deviceId: device.id,
        status: "confirmed",
        evidence: "court",
      }),
    ).toMatchObject({ ok: false, field: "evidence" });

    const saved = await setCompatibility(CATALOG, {
      productId: product.id,
      expectedVersion: product.version,
      deviceId: device.id,
      status: "confirmed",
      evidence: "Essai fictif en boutique : boîtier fermé correctement",
    });
    if (!saved.ok) throw new Error(saved.message);

    const rows = await listProductCompatibility(CATALOG, product.id);
    expect(rows).toEqual([
      expect.objectContaining({
        device: "AirPods 4",
        status: "confirmed",
        basis: "staff_verified",
        isDemo: true,
      }),
    ]);

    const pub = await getProductBySlug(product.slug);
    expect(pub?.compatibility).toEqual([
      {
        device: "AirPods 4",
        status: "confirmed",
        evidence: "Essai fictif en boutique : boîtier fermé correctement",
        basis: "staff_verified",
        isDemo: true,
      },
    ]);
    // Recherche par appareil et Finder : seulement les compatibilités non fictives.
    expect((await listProductsForDevice("airpods-4")).map((p) => p.id)).not.toContain(product.id);

    const removed = await setCompatibility(CATALOG, {
      productId: product.id,
      expectedVersion: saved.version,
      deviceId: device.id,
      status: null,
      evidence: null,
    });
    expect(removed).toMatchObject({ ok: true });
    expect(await listProductCompatibility(CATALOG, product.id)).toEqual([]);
  });

  it("déclaration du vendeur relevée : intouchable en démonstration, rien n'est écrit", async () => {
    const [device] = await listDeviceModels();
    if (!device) throw new Error("modèle relevé attendu");
    const [listed] = await listProductsForDevice(device.slug);
    if (!listed) throw new Error("produit relevé attendu");
    const before = await getAdminProduct(CATALOG, listed.id, false);
    if (!before) throw new Error("produit introuvable");
    const rows = await listProductCompatibility(CATALOG, listed.id);
    const vendorRow = rows.find((r) => r.basis === "vendor_listing");
    if (!vendorRow) throw new Error("déclaration du vendeur attendue");

    const refused = await setCompatibility(CATALOG, {
      productId: listed.id,
      expectedVersion: before.version,
      deviceId: vendorRow.deviceId,
      status: "incompatible",
      evidence: "Tentative de requalification en démonstration",
    });
    expect(refused).toMatchObject({ ok: false });
    expect((await getAdminProduct(CATALOG, listed.id, false))?.version).toBe(before.version);
    expect(await listProductCompatibility(CATALOG, listed.id)).toEqual(rows);
  });

  it("modèles d'appareils : création fictive, doublon refusé ; service client refusé", async () => {
    const name = `[DÉMO] Appareil ${randomUUID().slice(0, 6)}`;
    const created = await saveDevice(CATALOG, null, name, "Tests");
    expect(created).toMatchObject({ ok: true, isDemo: true });
    expect(await saveDevice(CATALOG, null, name.toUpperCase(), null)).toMatchObject({
      ok: false,
      field: "name",
    });
    // Un modèle fictif sans compatibilité confirmée n'apparaît pas dans le Finder.
    expect((await listDeviceModels()).map((d) => d.name)).not.toContain(name);
    expect(await saveDevice(SUPPORT, null, "Interdit", null)).toMatchObject({ ok: false });
  });
});
