import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ProductCard } from "@/components/commerce/product-card";
import { Container } from "@/components/layout/container";
import { ProductPurchase } from "@/components/storefront/product-purchase";
import { getServerEnv } from "@/config/env.server";
import { parseDescription } from "@/features/catalog/description";
import { editedFieldsText, observedFieldsText } from "@/features/catalog/provenance";
import { catalogHref } from "@/features/catalog/query-params";
import { getProductBySlug, getRelatedProducts } from "@/features/catalog/server/catalog";
import type { ProductDetail } from "@/features/catalog/types";
import { formatDate } from "@/lib/locale/dates";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const SLUG = /^[a-z0-9-]{1,120}$/;

async function load(slug: string) {
  return SLUG.test(slug) ? getProductBySlug(slug) : null;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const product = await load((await params).slug);
  if (!product) return { title: "Produit introuvable" };
  return {
    title: product.name,
    description: product.description?.split("\n")[0]?.slice(0, 160),
    alternates: { canonical: `/produits/${product.slug}` },
  };
}

export default async function ProductPage({ params, searchParams }: PageProps) {
  const product = await load((await params).slug);
  if (!product) notFound();
  const sp = await searchParams;
  const sku = typeof sp.variante === "string" ? sp.variante : undefined;
  const related = await getRelatedProducts(product, 4);
  const description = parseDescription(product.description);
  const demo = getServerEnv().DEMO_MODE;

  return (
    <>
      <Container className="flex flex-col gap-6 py-6 sm:py-10">
        <nav aria-label="Fil d'Ariane" className="text-xs text-fg-subtle">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li>
              <Link href="/" className="hover:text-fg">
                Accueil
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link href="/boutique" className="hover:text-fg">
                Boutique
              </Link>
            </li>
            {product.categorySlug && product.categoryName ? (
              <>
                <li aria-hidden="true">/</li>
                <li>
                  <Link
                    href={catalogHref({ category: product.categorySlug })}
                    className="hover:text-fg"
                  >
                    {product.categoryName}
                  </Link>
                </li>
              </>
            ) : null}
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="max-w-[16rem] truncate">
              {product.name}
            </li>
          </ol>
        </nav>

        {product.isDemo ? (
          <p className="mb-6 rounded-md bg-demo px-4 py-2.5 text-sm text-on-demo">
            Produit fictif [DÉMO] créé dans la console de démonstration : il ne fait pas partie du
            catalogue de CIS-TECH.
          </p>
        ) : null}
        <ProductPurchase product={product} initialSku={sku} />
      </Container>

      <Container className="grid gap-12 border-t border-line py-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-14">
        <section aria-labelledby="description-titre" className="flex flex-col gap-4">
          <h2 id="description-titre" className="font-display text-2xl font-medium">
            Description
          </h2>
          {description.length > 0 ? (
            <div className="flex max-w-prose flex-col gap-4 text-fg-muted">
              {description.map((block, i) =>
                block.kind === "list" ? (
                  <ul key={i} className="flex flex-col gap-2 border-l border-line pl-5">
                    {block.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p key={i}>{block.text}</p>
                ),
              )}
            </div>
          ) : (
            <p className="text-fg-muted">Aucune description publiée par CIS-TECH.</p>
          )}
          {demo && product.source ? (
            <p className="text-xs text-fg-subtle">
              {observedFieldsText(product.source.editedFields)} le{" "}
              {formatDate(product.source.observedAt)} sur{" "}
              <a
                href={product.source.url}
                rel="noopener noreferrer external"
                target="_blank"
                className="underline underline-offset-4 hover:text-fg"
              >
                le site public de CIS-TECH<span className="sr-only"> (nouvel onglet)</span>
              </a>
              {editedFieldsText(product.source.editedFields)
                ? `. Modifié depuis par l'équipe (démonstration) : ${editedFieldsText(product.source.editedFields)}.`
                : "."}
            </p>
          ) : null}
        </section>

        <section aria-labelledby="infos-titre" className="flex flex-col gap-4">
          <h2 id="infos-titre" className="font-display text-2xl font-medium">
            Informations pratiques
          </h2>
          <dl className="divide-y divide-line border-y border-line text-sm">
            <CompatibilityRows compatibility={product.compatibility} />
            {product.brand ? (
              <div className="grid grid-cols-[9rem_1fr] gap-3 py-4">
                <dt className="font-semibold">Marque</dt>
                <dd className="text-fg-muted">
                  {product.brand.name}
                  {product.brand.isDemo ? (
                    <span className="ml-2 text-xs font-semibold">[DÉMO] fictive</span>
                  ) : null}
                </dd>
              </div>
            ) : null}
            <div className="grid grid-cols-[9rem_1fr] gap-3 py-4">
              <dt className="font-semibold">Garantie</dt>
              <dd className="text-fg-muted">
                {product.warrantyMonths !== null
                  ? `${product.warrantyMonths} mois`
                  : "Non communiquée par CIS-TECH"}
              </dd>
            </div>
            <div className="grid grid-cols-[9rem_1fr] gap-3 py-4">
              <dt className="font-semibold">Caractéristiques</dt>
              <dd className="text-fg-muted">
                Aucune fiche technique publiée ; rien n&apos;est déduit des photos.
              </dd>
            </div>
            <div className="grid grid-cols-[9rem_1fr] gap-3 py-4">
              <dt className="font-semibold">Livraison</dt>
              <dd className="text-fg-muted">
                {demo
                  ? "Zones, frais et délais simulés pour la démonstration ; calculés à la commande."
                  : "Zones, frais et délais calculés à la commande ou confirmés par l'équipe."}
              </dd>
            </div>
            <div className="grid grid-cols-[9rem_1fr] gap-3 py-4">
              <dt className="font-semibold">Paiement</dt>
              <dd className="text-fg-muted">
                {demo
                  ? "Paiement à la livraison (simulé). Aucun paiement en ligne."
                  : "Paiement à la livraison. Aucun paiement en ligne."}
              </dd>
            </div>
          </dl>
        </section>
      </Container>

      {related.length > 0 ? (
        <section aria-labelledby="similaires-titre" className="border-t border-line py-12">
          <Container className="flex flex-col gap-8">
            <h2 id="similaires-titre" className="font-display text-2xl font-medium">
              Dans le même univers
            </h2>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 lg:grid-cols-4">
              {related.map((p) => (
                <li key={p.id}>
                  <ProductCard product={p} />
                </li>
              ))}
            </ul>
          </Container>
        </section>
      ) : null}
    </>
  );
}

/**
 * Compatibilités par origine (D-054) : déclaration du vendeur (non testée) d'un côté,
 * vérification de l'équipe avec sa preuve de l'autre ; aucune ligne = inconnu, rien n'est
 * déduit. Une vérification fictive de démonstration est signalée comme telle.
 */
function CompatibilityRows({ compatibility }: { compatibility: ProductDetail["compatibility"] }) {
  const vendor = compatibility.filter((c) => c.basis === "vendor_listing");
  const verified = compatibility.filter((c) => c.basis === "staff_verified");
  return (
    <>
      {vendor.length > 0 ? (
        <div className="flex flex-col gap-2 py-4">
          <dt className="font-semibold">Modèles proposés</dt>
          <dd className="flex flex-col gap-2 text-fg-muted">
            <span>{vendor.map((c) => c.device).join(", ")}</span>
            <span className="text-xs text-fg-subtle">
              Modèles déclarés par le vendeur ; non vérifiés.
            </span>
          </dd>
        </div>
      ) : null}
      {verified.length > 0 ? (
        <div className="flex flex-col gap-2 py-4">
          <dt className="font-semibold">Compatibilité vérifiée</dt>
          <dd>
            <ul className="flex flex-col gap-3">
              {verified.map((c) => (
                <li key={c.device} className="flex flex-col gap-1">
                  <span className="text-fg">
                    {c.device} :{" "}
                    <strong className="font-semibold">
                      {c.status === "confirmed" ? "compatible" : "non compatible"}
                    </strong>
                    {c.isDemo ? (
                      <span className="ml-2 text-xs font-semibold">[DÉMO] fictive</span>
                    ) : null}
                  </span>
                  <span className="text-xs text-fg-muted">Vérification : {c.evidence}</span>
                </li>
              ))}
            </ul>
          </dd>
        </div>
      ) : null}
    </>
  );
}
