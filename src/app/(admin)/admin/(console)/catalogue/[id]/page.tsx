import { ArrowLeft, ExternalLink } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BarcodeEditor, BrandPicker } from "@/components/admin/catalog/brand-barcode";
import { CompatibilityForm, CompatibilityList } from "@/components/admin/catalog/compatibility";
import { PhotoList, PhotoUploadForm } from "@/components/admin/catalog/photos";
import { ProductForm } from "@/components/admin/catalog/product-form";
import { ProductStatusControls } from "@/components/admin/catalog/product-status";
import { ProductStatusPill } from "@/components/admin/catalog/status-pill";
import { CostEditor, VariantEditor } from "@/components/admin/catalog/variant-editor";
import { ForbiddenNotice, PageHeader, Panel } from "@/components/admin/ui";
import { Badge } from "@/components/ui/badge";
import { publicationChecklist, variantMargin } from "@/features/catalog/admin-rules";
import { editedFieldsText } from "@/features/catalog/provenance";
import {
  type AdminProduct,
  type AdminVariant,
  catalogEditsAreDemo,
  getAdminProduct,
  listBrands,
  listCategoryOptions,
  listDevices,
  listProductCompatibility,
  listProductImages,
} from "@/features/catalog/server/admin-catalog";
import { formatXof, toXof } from "@/lib/commerce/money";
import { formatDate, formatShortDateTime } from "@/lib/locale/dates";
import { cn } from "@/lib/utils/cn";
import { staffPageAccess } from "@/server/auth/staff-page";

export const metadata: Metadata = { title: "Produit" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Params = Promise<{ id: string }>;
type Search = Promise<{ cree?: string | string[] }>;

export default async function AdminProductPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Search;
}) {
  const { session, allowed } = await staffPageAccess("catalog.read");
  if (!allowed) return <ForbiddenNotice what="le catalogue" />;
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const canSeeCosts = session.permissions.has("margins.view");
  const [product, categories, brands, devices, compatibility, editsAreDemo, photos] =
    await Promise.all([
      getAdminProduct(session.userId, id, canSeeCosts),
      listCategoryOptions(session.userId),
      listBrands(session.userId),
      listDevices(session.userId),
      listProductCompatibility(session.userId, id),
      catalogEditsAreDemo(session.userId),
      listProductImages(session.userId, id),
    ]);
  if (!product) notFound();
  const created = (await searchParams).cree === "1";
  const canWrite = session.permissions.has("catalog.write");
  const editable = canWrite && product.status !== "archived";
  const activeVariants = product.variants.filter((v) => v.status === "active").length;
  const checklist = publicationChecklist({
    hasCategory: product.categoryId !== null,
    activeVariants,
    imageCount: product.imageCount,
    hasDescription: Boolean(product.description || product.shortDescription),
  });
  const edited = editedFieldsText(product.editedFields);

  return (
    <>
      <div className="px-4 pt-6 sm:px-8 lg:pt-10">
        <Link
          href="/admin/catalogue"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-fg-muted hover:text-fg"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Catalogue
        </Link>
      </div>
      <PageHeader
        title={product.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <ProductStatusPill status={product.status} />
            {product.isDemo ? <Badge tone="demo">Produit fictif [DÉMO]</Badge> : null}
            <span className="text-sm">/{product.slug}</span>
          </span>
        }
        actions={
          product.status === "active" ? (
            <Link
              href={`/produits/${product.slug}` as Route}
              className="inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium text-fg hover:bg-surface"
            >
              Voir sur la boutique
              <ExternalLink aria-hidden="true" className="size-4" />
            </Link>
          ) : null
        }
      />

      <div className="flex flex-col gap-4 px-4 sm:px-8">
        {created ? (
          <p
            role="status"
            className="rounded-md bg-success-bg px-4 py-2.5 text-sm font-medium text-success"
          >
            Brouillon créé{product.isDemo ? " (fictif, démonstration)" : ""}. Complétez-le puis
            publiez-le.
          </p>
        ) : null}

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="flex min-w-0 flex-col gap-4">
            <Panel
              title="Variantes et prix"
              action={
                editable ? (
                  <VariantEditor
                    productId={product.id}
                    slug={product.slug}
                    version={product.version}
                    productName={product.name}
                    variant={null}
                  />
                ) : null
              }
            >
              <VariantsTable product={product} canSeeCosts={canSeeCosts} editable={editable} />
            </Panel>

            <Panel title="Codes-barres (facultatifs)">
              <BarcodesSection product={product} editable={editable} />
            </Panel>

            <Panel title="Photos">
              <div className="flex flex-col gap-4">
                <PhotoList
                  product={{ productId: product.id, slug: product.slug, version: product.version }}
                  photos={photos}
                  editable={editable}
                  sourceLocked={editsAreDemo}
                />
                {editable ? (
                  <PhotoUploadForm
                    product={{
                      productId: product.id,
                      slug: product.slug,
                      version: product.version,
                    }}
                    full={photos.length >= 12}
                  />
                ) : null}
              </div>
            </Panel>

            <Panel title="Compatibilité appareils">
              <div className="flex flex-col gap-4">
                <CompatibilityList
                  product={{ productId: product.id, slug: product.slug, version: product.version }}
                  rows={compatibility}
                  editable={editable}
                  sourceLocked={editsAreDemo}
                />
                {editable ? (
                  <CompatibilityForm
                    product={{
                      productId: product.id,
                      slug: product.slug,
                      version: product.version,
                    }}
                    devices={devices}
                    lockedDeviceIds={
                      editsAreDemo
                        ? compatibility.filter((c) => !c.isDemo).map((c) => c.deviceId)
                        : []
                    }
                  />
                ) : null}
                <Link
                  href="/admin/catalogue/appareils"
                  className="inline-flex min-h-11 items-center text-sm font-medium text-interactive underline-offset-4 hover:underline"
                >
                  {canWrite ? "Gérer les appareils" : "Voir les appareils"}
                </Link>
              </div>
            </Panel>

            <Panel title="Informations">
              <ProductForm
                mode="edit"
                categories={categories}
                productId={product.id}
                slug={product.slug}
                version={product.version}
                readOnly={!editable}
                initial={{
                  name: product.name,
                  categoryId: product.categoryId,
                  shortDescription: product.shortDescription,
                  description: product.description,
                  warrantyMonths: product.warrantyMonths,
                }}
              />
            </Panel>
          </div>

          <div className="order-first flex flex-col gap-4 xl:order-none">
            <Panel title="Publication">
              <ProductStatusControls
                productId={product.id}
                slug={product.slug}
                version={product.version}
                status={product.status}
                checklist={checklist}
                canWrite={canWrite}
              />
            </Panel>

            <Panel title="Marque">
              {editable ? (
                <BrandPicker
                  product={{ productId: product.id, slug: product.slug, version: product.version }}
                  brands={brands
                    .filter((b) => b.isActive)
                    .map((b) => ({ id: b.id, name: b.name, isDemo: b.isDemo }))}
                  current={product.brandId}
                />
              ) : (
                <p className="text-sm text-fg">
                  {product.brandName ?? "Inconnue"}
                  {product.brandIsDemo ? " [DÉMO]" : ""}
                </p>
              )}
              <Link
                href="/admin/catalogue/marques"
                className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-interactive underline-offset-4 hover:underline"
              >
                {canWrite ? "Gérer les marques" : "Voir les marques"}
              </Link>
            </Panel>

            <Panel title="Provenance">
              <dl className="flex flex-col gap-3 text-sm">
                {product.source ? (
                  <div>
                    <dt className="text-fg-muted">Relevé sur le site officiel</dt>
                    <dd className="text-fg">
                      le {formatDate(product.source.observedAt)} ·{" "}
                      <a
                        href={product.source.url}
                        rel="noopener noreferrer external"
                        target="_blank"
                        className="underline underline-offset-4"
                      >
                        source<span className="sr-only"> (nouvel onglet)</span>
                      </a>
                    </dd>
                  </div>
                ) : (
                  <div>
                    <dt className="text-fg-muted">Origine</dt>
                    <dd className="text-fg">Créé dans la console</dd>
                  </div>
                )}
                {edited ? (
                  <div>
                    <dt className="text-fg-muted">Modifié depuis par l&apos;équipe</dt>
                    <dd className="text-fg">
                      {edited}. La boutique ne présente plus ces champs comme relevés.
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-fg-muted">Photos</dt>
                  <dd className="text-fg">{photoSummary(photos)}</dd>
                </div>
                <div>
                  <dt className="text-fg-muted">Dernière modification</dt>
                  <dd className="text-fg">{formatShortDateTime(product.updatedAt)}</dd>
                </div>
              </dl>
            </Panel>
          </div>
        </div>
      </div>
    </>
  );
}

function VariantsTable({
  product,
  canSeeCosts,
  editable,
}: {
  product: AdminProduct;
  canSeeCosts: boolean;
  editable: boolean;
}) {
  if (product.variants.length === 0) {
    return <p className="text-sm text-fg-muted">Aucune variante.</p>;
  }
  const demoCost = product.variants.some(
    (v) => v.cost !== undefined && v.cost !== null && v.costIsDemo,
  );
  return (
    <>
      <div className="relative -mx-4 overflow-x-auto sm:-mx-6">
        <table className={cn("w-full text-left text-sm", canSeeCosts && "min-w-[36rem]")}>
          <caption className="sr-only">Variantes de {product.name}</caption>
          <thead className="border-b border-line text-fg-muted">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-medium sm:px-6">
                Variante
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">
                Prix
              </th>
              {canSeeCosts ? (
                <>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    Coût
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    Marge
                  </th>
                </>
              ) : null}
              {editable ? (
                <th scope="col" className="px-4 py-2.5 text-right font-medium sm:px-6">
                  <span className="sr-only">Actions</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {product.variants.map((variant) => (
              <VariantRow
                key={variant.id}
                product={product}
                variant={variant}
                canSeeCosts={canSeeCosts}
                editable={editable}
              />
            ))}
          </tbody>
        </table>
      </div>
      {canSeeCosts ? (
        <p className="mt-3 text-xs text-fg-muted">
          Coûts visibles par la direction uniquement. Vide = inconnu : la marge n&apos;est pas
          calculée.{demoCost ? " Les coûts saisis en démonstration sont fictifs." : ""}
        </p>
      ) : null}
    </>
  );
}

function VariantRow({
  product,
  variant,
  canSeeCosts,
  editable,
}: {
  product: AdminProduct;
  variant: AdminVariant;
  canSeeCosts: boolean;
  editable: boolean;
}) {
  const archived = variant.status === "archived";
  const margin = variantMargin(variant.price, variant.cost ?? null);
  const label = variant.name === "Standard" ? product.name : `${product.name} — ${variant.name}`;
  return (
    <tr className={archived ? "text-fg-muted" : undefined}>
      <th scope="row" className="px-4 py-3 text-left align-middle font-normal sm:px-6">
        <span className="block font-medium text-fg">{variant.name}</span>
        <span className="block text-xs text-fg-muted">
          {variant.sku}
          {variant.isDefault ? " · par défaut" : ""}
          {archived ? " · archivée" : ""}
        </span>
      </th>
      <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
        <span className="text-fg">{formatXof(toXof(variant.price))}</span>
        {variant.compareAt !== null ? (
          <span className="block text-xs text-fg-muted line-through">
            <span className="sr-only">Ancien prix : </span>
            {formatXof(toXof(variant.compareAt))}
          </span>
        ) : null}
      </td>
      {canSeeCosts ? (
        <>
          <td className="px-3 py-2">
            {editable ? (
              <CostEditor
                productId={product.id}
                variantId={variant.id}
                label={label}
                cost={variant.cost ?? null}
              />
            ) : (
              <span className="tabular-nums">
                {variant.cost === null || variant.cost === undefined
                  ? "Inconnu"
                  : formatXof(toXof(variant.cost))}
              </span>
            )}
          </td>
          <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
            {margin === null ? (
              <span className="text-fg-muted">—</span>
            ) : (
              <span className={margin.amount < 0 ? "font-semibold text-danger" : "text-fg"}>
                {formatXof(toXof(Math.abs(margin.amount)))}
                {margin.amount < 0 ? " de perte" : ""}
                <span className="block text-xs text-fg-muted">
                  {margin.percent.toLocaleString("fr-FR")} %
                </span>
              </span>
            )}
          </td>
        </>
      ) : null}
      {editable ? (
        <td className="px-4 py-3 text-right sm:px-6">
          <VariantEditor
            productId={product.id}
            slug={product.slug}
            version={product.version}
            productName={product.name}
            variant={{
              id: variant.id,
              sku: variant.sku,
              name: variant.name,
              price: variant.price,
              compareAt: variant.compareAt,
              status: variant.status,
            }}
          />
        </td>
      ) : null}
    </tr>
  );
}

function BarcodesSection({ product, editable }: { product: AdminProduct; editable: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-fg-muted">
        Code fabricant (GTIN/EAN, clé de contrôle vérifiée) s&apos;il figure sur l&apos;emballage,
        ou code interne de préfixe 20 réservé à l&apos;usage du magasin.
      </p>
      <ul className="flex flex-col divide-y divide-line">
        {product.variants.map((variant) => {
          const label =
            variant.name === "Standard" ? product.name : `${product.name} — ${variant.name}`;
          return (
            <li key={variant.id} className="flex flex-col gap-2 py-3 lg:flex-row lg:items-start">
              <div className="min-w-0 lg:w-48 lg:pt-2.5">
                <p className="truncate text-sm font-medium text-fg">{variant.name}</p>
                <p className="text-xs text-fg-muted">{variant.sku}</p>
              </div>
              {editable ? (
                <BarcodeEditor
                  product={{ productId: product.id, slug: product.slug, version: product.version }}
                  variantId={variant.id}
                  label={label}
                  barcode={variant.barcode}
                />
              ) : (
                <p className="font-mono text-sm text-fg lg:pt-2.5">
                  {variant.barcode ?? <span className="font-sans text-fg-muted">Aucun</span>}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** « 1 photo relevée sur le site officiel, 2 photos ajoutées en démonstration (fictives) ». */
function photoSummary(photos: readonly { isDemo: boolean }[]): string {
  if (photos.length === 0) return "Aucune.";
  const count = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
  const observed = photos.filter((p) => !p.isDemo).length;
  const demo = photos.length - observed;
  return [
    observed > 0
      ? count(observed, "photo relevée", "photos relevées") + " sur le site officiel"
      : null,
    demo > 0
      ? count(demo, "photo ajoutée", "photos ajoutées") +
        ` en démonstration (${demo > 1 ? "fictives" : "fictive"})`
      : null,
  ]
    .filter(Boolean)
    .join(", ");
}
