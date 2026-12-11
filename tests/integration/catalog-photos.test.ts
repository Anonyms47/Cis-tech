import { randomUUID } from "node:crypto";

import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { productCreateSchema, productInfoSchema } from "@/features/catalog/admin-rules";
import { processProductPhoto } from "@/features/catalog/media/process";
import {
  addProductImage,
  deleteProductImage,
  getAdminProduct,
  listCategoryOptions,
  listProductImages,
  setProductStatus,
  updateProduct,
  updateProductImage,
} from "@/features/catalog/server/admin-catalog";
import { getProductBySlug } from "@/features/catalog/server/catalog";
import { asUser, asVisitor, withActor } from "@/server/db/client";

// Comptes d'équipe FICTIFS chargés par scripts/db/dev-fixtures.sql.
const CATALOG = "d0000000-0000-4000-8000-000000000003";
const SUPPORT = "d0000000-0000-4000-8000-000000000005";

async function draftDemoProduct() {
  const name = `[DÉMO] Photos intégration ${randomUUID().slice(0, 8)}`;
  const { createProduct } = await import("@/features/catalog/server/admin-catalog");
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
  const admin = await getAdminProduct(CATALOG, created.id, false);
  if (!admin) throw new Error("produit introuvable");
  return admin;
}

/** Vraie photo JPEG 1200×800 avec métadonnées EXIF (appareil) à retirer. */
async function jpeg(color: string) {
  return sharp({ create: { width: 1200, height: 800, channels: 3, background: color } })
    .jpeg()
    .withExif({ IFD0: { Make: "Appareil-test", Model: "Integration" } })
    .toBuffer();
}

const readMedia = (actor: Parameters<typeof withActor>[0], path: string) =>
  withActor(
    actor,
    (tx) => tx<{ n: number }[]>`
    select count(*)::int as n from public.media_objects where path = ${path}`,
  ).then((r) => r[0]?.n ?? 0);

describe("photos produits (D-055)", () => {
  it("envoi, lecture sous RLS, ordre, texte alternatif et suppression", async () => {
    const product = await draftDemoProduct();
    const processed = await processProductPhoto(await jpeg("#2563eb"));
    const added = await addProductImage(CATALOG, {
      productId: product.id,
      expectedVersion: product.version,
      alt: "Vue de face sur fond clair",
      presentation: "packshot",
      rightsConfirmed: true,
      ...processed,
    });
    if (!added.ok) throw new Error(added.message);
    expect(added.isDemo).toBe(true);

    const [photo] = await listProductImages(CATALOG, product.id);
    expect(photo?.isDemo).toBe(true);
    expect(photo?.src).toMatch(/^\/media\/[0-9a-f-]{36}\.webp$/);
    expect(photo?.thumbSrc).toMatch(/^\/media\/[0-9a-f-]{36}-thumb\.webp$/);
    const path = (photo?.src ?? "").slice(1);

    // Brouillon : invisible des visiteurs, lisible par l'équipe.
    expect(await readMedia(asVisitor, path)).toBe(0);
    expect(await readMedia(asUser(SUPPORT), path)).toBe(1);

    // Octets stockés : WebP sans l'EXIF d'origine.
    const [stored] = await withActor(
      asUser(CATALOG),
      (tx) => tx<{ bytes: Uint8Array }[]>`
      select bytes from public.media_objects where path = ${path}`,
    );
    const meta = await sharp(Buffer.from(stored?.bytes ?? new Uint8Array())).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();

    // Publication : la photo devient visible et la fiche la signale fictive.
    const second = await addProductImage(CATALOG, {
      productId: product.id,
      expectedVersion: added.version,
      alt: "Vue de dos",
      presentation: "scene",
      rightsConfirmed: true,
      ...(await processProductPhoto(await jpeg("#14161a"))),
    });
    if (!second.ok) throw new Error(second.message);
    const published = await setProductStatus(CATALOG, product.id, second.version, "active");
    expect(published.ok).toBe(true);
    expect(await readMedia(asVisitor, path)).toBe(1);
    const detail = await getProductBySlug(product.slug);
    expect(detail?.images.map((i) => i.isDemo)).toEqual([true, true]);
    expect(detail?.images[0]?.src).toBe(`/${path}`);

    // Réordonner puis modifier le texte alternatif.
    const current = await getAdminProduct(CATALOG, product.id, false);
    const images = await listProductImages(CATALOG, product.id);
    const moved = await updateProductImage(CATALOG, {
      productId: product.id,
      expectedVersion: current?.version ?? 0,
      imageId: images[1]?.id ?? "",
      alt: null,
      move: -1,
    });
    if (!moved.ok) throw new Error(moved.message);
    expect((await listProductImages(CATALOG, product.id)).map((i) => i.alt)).toEqual([
      "Vue de dos",
      "Vue de face sur fond clair",
    ]);

    // Version périmée : refus sans rien écraser.
    const stale = await updateProductImage(CATALOG, {
      productId: product.id,
      expectedVersion: current?.version ?? 0,
      imageId: images[0]?.id ?? "",
      alt: "Texte écrasé",
      move: 0,
    });
    expect(stale.ok).toBe(false);

    // Dernière photo d'un produit publié : suppression refusée.
    const del = await deleteProductImage(CATALOG, product.id, moved.version, images[0]?.id ?? "");
    if (!del.ok) throw new Error(del.message);
    expect(await readMedia(asUser(CATALOG), path)).toBe(0);
    const remaining = await listProductImages(CATALOG, product.id);
    const last = await deleteProductImage(CATALOG, product.id, del.version, remaining[0]?.id ?? "");
    expect(last.ok).toBe(false);
  });

  it("le service client ne peut pas envoyer de photo", async () => {
    const product = await draftDemoProduct();
    const outcome = await addProductImage(SUPPORT, {
      productId: product.id,
      expectedVersion: product.version,
      alt: "Tentative",
      presentation: "packshot",
      rightsConfirmed: true,
      ...(await processProductPhoto(await jpeg("#969da8"))),
    });
    expect(outcome.ok).toBe(false);
  });

  it("droit d'usage non confirmé : refus", async () => {
    const product = await draftDemoProduct();
    const outcome = await addProductImage(CATALOG, {
      productId: product.id,
      expectedVersion: product.version,
      alt: "Sans droits",
      presentation: "packshot",
      rightsConfirmed: false,
      ...(await processProductPhoto(await jpeg("#ffffff"))),
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.field).toBe("rights");
  });
});
