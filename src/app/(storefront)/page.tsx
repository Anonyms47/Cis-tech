import { getServerEnv } from "@/config/env.server";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { ProductCard } from "@/components/commerce/product-card";
import { ProductPhoto } from "@/components/commerce/product-photo";
import { Container } from "@/components/layout/container";
import { OctagonFrame } from "@/components/storefront/octagon-frame";
import { ButtonLink } from "@/components/ui/button";
import { SITE } from "@/config/site";
import { keyPoints } from "@/features/catalog/description";
import {
  getCatalogObservedAt,
  getHomeSelection,
  getSpotlightProduct,
  getUniverseShowcase,
} from "@/features/catalog/server/catalog";
import { formatXof } from "@/lib/commerce/money";
import { formatDate } from "@/lib/locale/dates";
import { cn } from "@/lib/utils/cn";
import { photoSource } from "@/features/catalog/media/source";

export const metadata: Metadata = {
  title: { absolute: `${SITE.brandName} — ${SITE.commercialSignature}` },
};

/** Recherches réellement prises en charge (synonymes administrables, spécification 04 / ST-03). */
const SEARCH_EXAMPLES = ["powerbank", "type c", "écouteurs", "trépied", "ring light"];

export default async function HomePage() {
  const demo = getServerEnv().DEMO_MODE;
  const [universes, selection, observedAt] = await Promise.all([
    getUniverseShowcase(),
    getHomeSelection(5),
    getCatalogObservedAt(),
  ]);
  // Ouverture : le produit photographié de l'univers Audio (silhouette lisible sur plaque blanche).
  const hero = selection.find((p) => p.universeSlug === "audio") ?? selection[0] ?? null;
  const spotlight = await getSpotlightProduct(hero ? [hero.id] : []);
  const productCount = universes.reduce((n, u) => n + u.productCount, 0);

  return (
    <>
      {/* 1 — Ouverture éditoriale sombre ; le produit est visible immédiatement. */}
      <section data-surface="dark" className="relative overflow-hidden bg-background text-fg">
        <Container className="grid items-center gap-8 py-8 sm:gap-10 sm:py-16 lg:grid-cols-[1.15fr_0.85fr] lg:py-24">
          <div className="relative z-[1] flex flex-col gap-5 sm:gap-6">
            <p className="flex items-center gap-3 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
              <span aria-hidden="true" className="h-px w-8 bg-accent" />
              CIS-TECH · Dakar
            </p>
            <h1 className="font-display text-5xl font-medium">
              La Tech,
              <br />à ton rythme.
            </h1>
            <p className="max-w-[34rem] text-[0.9375rem] text-fg-muted sm:text-lg">
              Écouteurs, énergie, éclairage, accessoires et coques :{" "}
              <strong className="font-semibold text-fg">{productCount} produits</strong> du
              catalogue CIS-TECH
              {demo && observedAt ? `, aux prix relevés le ${formatDate(observedAt)}` : ""}.
            </p>
            <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
              <ButtonLink href="/boutique" size="lg" className="max-sm:px-3">
                Explorer la boutique
              </ButtonLink>
              <ButtonLink href="/finder" size="lg" variant="secondary" className="max-sm:px-3">
                Trouver ma tech
              </ButtonLink>
            </div>
          </div>
          {hero?.image ? (
            <Link
              href={`/produits/${hero.slug}`}
              className="group relative mx-auto w-full max-w-[17rem] rounded-sm sm:max-w-[26rem] lg:mx-0 lg:justify-self-end"
            >
              <OctagonFrame className="absolute -inset-3 text-line sm:-inset-5" />
              <div className="chamfer chamfer-lg relative aspect-[4/5] bg-white">
                <Image
                  {...photoSource(hero.image.src, "26rem")}
                  alt={hero.image.alt}
                  width={hero.image.width}
                  height={hero.image.height}
                  priority
                  loading="eager"
                  sizes="(min-width: 1024px) 26rem, 90vw"
                  className="size-full object-contain p-[10%] transition-transform duration-500 ease-standard group-hover:scale-[1.02] motion-reduce:transition-none"
                />
              </div>
              <span className="relative mt-4 flex items-baseline justify-between gap-4 text-sm">
                <span className="font-medium">{hero.name}</span>
                <span className="tabular text-fg-muted">{formatXof(hero.priceMin)}</span>
              </span>
            </Link>
          ) : null}
        </Container>
      </section>

      {/* 2 — Les cinq univers, composition asymétrique. */}
      <section aria-labelledby="univers-titre" className="py-[var(--space-section)]">
        <Container className="flex flex-col gap-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="univers-titre" className="font-display text-3xl font-medium">
              Cinq univers
            </h2>
            <Link
              href="/boutique"
              className="inline-flex items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline"
            >
              Tout le catalogue <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:grid-rows-2">
            {universes.map((u, i) => (
              <li key={u.slug} className={cn(i === 0 && "col-span-2 lg:row-span-2", "min-h-0")}>
                <Link
                  href={`/boutique?univers=${u.slug}`}
                  className="group relative block h-full rounded-sm"
                >
                  <div
                    className={cn(
                      "chamfer relative overflow-hidden bg-surface-muted",
                      i === 0 ? "aspect-[4/3] lg:aspect-auto lg:h-full" : "aspect-square",
                    )}
                  >
                    {u.image ? (
                      <ProductPhoto
                        image={u.image}
                        sizes={
                          i === 0
                            ? "(min-width: 1024px) 45vw, 92vw"
                            : "(min-width: 1024px) 22vw, 46vw"
                        }
                        padding="p-[14%]"
                        className="absolute inset-0 transition-transform duration-300 ease-standard group-hover:scale-[1.04] motion-reduce:group-hover:scale-100"
                      />
                    ) : null}
                    <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-4 sm:p-5">
                      <span
                        className={cn(
                          "font-display font-medium",
                          i === 0 ? "text-2xl sm:text-3xl" : "text-lg sm:text-xl",
                        )}
                      >
                        {u.name}
                      </span>
                      <span className="tabular text-xs text-fg-muted">
                        {u.productCount} produit{u.productCount > 1 ? "s" : ""}
                      </span>
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      {/* 3 — Sélection réelle : un produit photographié par univers. */}
      {selection.length > 0 ? (
        <section aria-labelledby="selection-titre" className="pb-[var(--space-section)]">
          <Container className="flex flex-col gap-8">
            <div className="flex flex-col gap-2">
              <h2 id="selection-titre" className="font-display text-3xl font-medium">
                La sélection
              </h2>
              <p className="text-fg-muted">Un produit de chaque univers, au prix relevé.</p>
            </div>
            <ul className="-mx-[var(--gutter)] flex snap-x snap-mandatory [scrollbar-width:thin] gap-4 overflow-x-auto px-[var(--gutter)] pb-2 lg:mx-0 lg:grid lg:grid-cols-5 lg:overflow-visible lg:px-0">
              {selection.map((p) => (
                <li
                  key={p.id}
                  className="w-[44vw] max-w-[16rem] shrink-0 snap-start lg:w-auto lg:max-w-none"
                >
                  <ProductCard product={p} sizes="(min-width: 1024px) 18vw, 44vw" />
                </li>
              ))}
            </ul>
          </Container>
        </section>
      ) : null}

      {/* 4 — Projecteur : un produit, sa description d'origine, sans superlatif ajouté. */}
      {spotlight?.image ? (
        <section
          data-surface="dark"
          aria-labelledby="projecteur-titre"
          className="overflow-hidden bg-background py-[var(--space-section)] text-fg"
        >
          <Container className="grid items-center gap-10 lg:grid-cols-2">
            <div className="chamfer chamfer-lg relative order-2 aspect-square bg-white lg:order-1">
              <Image
                {...photoSource(spotlight.image.src, "45vw")}
                alt={spotlight.image.alt}
                width={spotlight.image.width}
                height={spotlight.image.height}
                sizes="(min-width: 1024px) 45vw, 92vw"
                className="size-full object-contain p-[12%]"
              />
            </div>
            <div className="order-1 flex flex-col gap-6 lg:order-2">
              <p className="text-xs font-semibold tracking-wide text-fg-subtle uppercase">
                En projecteur · {spotlight.categoryName}
              </p>
              <h2 id="projecteur-titre" className="font-display text-4xl font-medium">
                {spotlight.name}
              </h2>
              <ul className="flex flex-col gap-3 border-l border-line pl-5 text-fg-muted">
                {keyPoints(spotlight.description, 4).map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-5">
                <ButtonLink href={`/produits/${spotlight.slug}`} size="lg">
                  Voir le produit
                </ButtonLink>
                <p className="tabular text-lg font-semibold">
                  {spotlight.priceMin === spotlight.priceMax
                    ? formatXof(spotlight.priceMin)
                    : `dès ${formatXof(spotlight.priceMin)}`}
                </p>
              </div>
              <p className="text-xs text-fg-subtle">Description reprise du site officiel.</p>
            </div>
          </Container>
        </section>
      ) : null}

      {/* 5 — Achat guidé : Finder et recherche tolérante (fonctionnalités réelles). */}
      <section aria-labelledby="guide-titre" className="py-[var(--space-section)]">
        <Container className="grid gap-4 md:grid-cols-[1.3fr_1fr]">
          <h2 id="guide-titre" className="sr-only">
            Trouver le bon produit
          </h2>
          <Link
            href="/finder"
            className="group chamfer-corner relative flex min-h-64 flex-col justify-between gap-8 bg-surface-muted p-6 sm:p-10"
          >
            <span className="text-xs font-semibold tracking-wide text-fg-subtle uppercase">
              Trouver ma tech
            </span>
            <span className="flex flex-col gap-3">
              <span className="font-display text-3xl font-medium">
                Dis-nous ce qu&apos;il te faut.
              </span>
              <span className="max-w-md text-fg-muted">
                Besoin, budget, priorité : jusqu&apos;à trois produits du catalogue, avec la raison
                de chaque choix.
              </span>
            </span>
            <span className="inline-flex items-center gap-2 text-sm font-semibold">
              Commencer
              <ArrowUpRight
                aria-hidden="true"
                className="size-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
              />
            </span>
          </Link>
          <div className="flex flex-col justify-between gap-6 border border-line p-6 sm:p-10">
            <div className="flex flex-col gap-3">
              <p className="text-xs font-semibold tracking-wide text-fg-subtle uppercase">
                Recherche
              </p>
              <p className="font-display text-2xl font-medium">Écris comme tu parles.</p>
              <p className="text-fg-muted">
                Accents, fautes de frappe et mots courants sont compris.
              </p>
            </div>
            <ul className="flex flex-wrap gap-2">
              {SEARCH_EXAMPLES.map((q) => (
                <li key={q}>
                  <Link
                    href={`/boutique?q=${encodeURIComponent(q)}`}
                    className="inline-flex h-11 items-center rounded-full border border-line-strong px-4 text-sm hover:border-fg"
                  >
                    {q}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </Container>
      </section>

      {demo ? (
        <>
          {/* 6 — Transparence de la démonstration : ce qui est réel, ce qui est simulé. */}
          <section aria-labelledby="transparence-titre" className="border-t border-line py-12">
            <Container className="grid gap-8 md:grid-cols-[1fr_3fr]">
              <h2 id="transparence-titre" className="font-display text-xl font-medium">
                Ce que tu vois ici
              </h2>
              <dl className="grid gap-6 text-sm sm:grid-cols-3">
                <div className="flex flex-col gap-1">
                  <dt className="font-semibold">Catalogue et prix réels</dt>
                  <dd className="text-fg-muted">
                    Relevés sur le site public de CIS-TECH
                    {observedAt ? ` le ${formatDate(observedAt)}` : ""}, sans modification.
                  </dd>
                </div>
                <div className="flex flex-col gap-1">
                  <dt className="font-semibold">Stocks simulés</dt>
                  <dd className="text-fg-muted">
                    Le site officiel n&apos;en publie pas : chaque disponibilité affichée est
                    marquée « stock simulé ».
                  </dd>
                </div>
                <div className="flex flex-col gap-1">
                  <dt className="font-semibold">Commandes sans effet</dt>
                  <dd className="text-fg-muted">
                    Aucune commande, aucun paiement ni message n&apos;est transmis à CIS-TECH.
                  </dd>
                </div>
              </dl>
            </Container>
          </section>
        </>
      ) : null}
    </>
  );
}
