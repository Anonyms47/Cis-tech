import { SlidersHorizontal, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ProductCard } from "@/components/commerce/product-card";
import { Container } from "@/components/layout/container";
import { SortSelect } from "@/components/storefront/sort-select";
import { buttonStyles } from "@/components/ui/button";
import { catalogHref, parseCatalogParams } from "@/features/catalog/query-params";
import {
  getCategoryTree,
  getPriceBounds,
  listProducts,
  recordSearchMiss,
} from "@/features/catalog/server/catalog";
import type { CatalogQuery, CategoryNode } from "@/features/catalog/types";
import { formatXof, toXof } from "@/lib/commerce/money";
import { cn } from "@/lib/utils/cn";

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function resolveScope(tree: CategoryNode[], query: CatalogQuery) {
  if (query.category) {
    for (const u of tree) {
      const c = u.children.find((child) => child.slug === query.category);
      if (c) return { universe: u, category: c };
    }
  }
  const universe = tree.find((u) => u.slug === query.universe);
  return { universe, category: undefined };
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const query = parseCatalogParams(await searchParams);
  const tree = await getCategoryTree();
  const { universe, category } = resolveScope(tree, query);
  const title = query.q
    ? `Recherche « ${query.q} »`
    : (category?.name ?? universe?.name ?? "Boutique");
  return { title };
}

export default async function ShopPage({ searchParams }: PageProps) {
  const query = parseCatalogParams(await searchParams);
  const [tree, bounds] = await Promise.all([getCategoryTree(), getPriceBounds()]);
  const { universe, category } = resolveScope(tree, query);
  // Le filtre le plus précis l'emporte ; un slug inconnu est ignoré (aucune page vide trompeuse).
  const effective: CatalogQuery = {
    ...query,
    universe: category ? undefined : universe?.slug,
    category: category?.slug,
  };
  const listing = await listProducts(effective);
  if (query.q && listing.total === 0 && (query.page ?? 1) === 1) {
    await recordSearchMiss(query.q);
  }

  const heading = query.q
    ? `« ${query.q} »`
    : (category?.name ?? universe?.name ?? "Toute la boutique");
  const hasFilters = Boolean(
    effective.universe ||
    effective.category ||
    effective.minPrice !== undefined ||
    effective.maxPrice !== undefined,
  );

  return (
    <Container className="flex flex-col gap-8 py-8 sm:py-12">
      <header className="flex flex-col gap-3">
        <nav aria-label="Fil d'Ariane" className="text-xs text-fg-subtle">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li>
              <Link href="/" className="hover:text-fg">
                Accueil
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              {universe || query.q ? (
                <Link href="/boutique" className="hover:text-fg">
                  Boutique
                </Link>
              ) : (
                <span aria-current="page">Boutique</span>
              )}
            </li>
            {universe ? (
              <>
                <li aria-hidden="true">/</li>
                <li>
                  {category ? (
                    <Link href={catalogHref({ universe: universe.slug })} className="hover:text-fg">
                      {universe.name}
                    </Link>
                  ) : (
                    <span aria-current="page">{universe.name}</span>
                  )}
                </li>
              </>
            ) : null}
            {category ? (
              <>
                <li aria-hidden="true">/</li>
                <li aria-current="page">{category.name}</li>
              </>
            ) : null}
          </ol>
        </nav>
        {query.q ? <p className="text-sm text-fg-muted">Résultats de recherche pour</p> : null}
        <h1 className="font-display text-4xl font-medium break-words">{heading}</h1>
        <p className="tabular text-sm text-fg-muted" aria-live="polite">
          {listing.total} produit{listing.total > 1 ? "s" : ""}
        </p>
      </header>

      {/* Univers : navigation rapide, toujours visible. */}
      <nav aria-label="Univers" className="-mx-[var(--gutter)] overflow-x-auto px-[var(--gutter)]">
        <ul className="flex gap-2 pb-1">
          <li>
            <Link
              href={catalogHref({ ...query, universe: undefined, category: undefined, page: 1 })}
              aria-current={!universe ? "page" : undefined}
              className="inline-flex h-11 items-center rounded-full border border-line-strong px-4 text-sm whitespace-nowrap aria-[current=page]:border-fg aria-[current=page]:bg-interactive aria-[current=page]:text-on-interactive"
            >
              Tout
            </Link>
          </li>
          {tree.map((u) => (
            <li key={u.slug}>
              <Link
                href={catalogHref({ ...query, universe: u.slug, category: undefined, page: 1 })}
                aria-current={universe?.slug === u.slug ? "page" : undefined}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-line-strong px-4 text-sm whitespace-nowrap aria-[current=page]:border-fg aria-[current=page]:bg-interactive aria-[current=page]:text-on-interactive"
              >
                {u.name}
                <span className="tabular text-xs opacity-70">{u.productCount}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[15rem_1fr]">
        {/* Filtres : formulaire GET (fonctionne sans JavaScript, URL partageable). */}
        <aside
          aria-label="Filtres"
          className="lg:sticky lg:top-[calc(var(--header-height)+1rem)] lg:self-start"
        >
          <details
            className="group border border-line lg:hidden"
            open={effective.minPrice !== undefined || effective.maxPrice !== undefined || undefined}
          >
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontal aria-hidden="true" className="size-4" /> Filtres
              </span>
              <span className="text-xs font-normal text-fg-subtle group-open:hidden">Afficher</span>
              <span className="hidden text-xs font-normal text-fg-subtle group-open:inline">
                Masquer
              </span>
            </summary>
            <FilterForm
              query={query}
              universe={universe}
              category={category}
              bounds={bounds}
              hasFilters={hasFilters}
              className="p-4"
            />
          </details>
          <FilterForm
            query={query}
            universe={universe}
            category={category}
            bounds={bounds}
            hasFilters={hasFilters}
            className="max-lg:hidden"
          />
        </aside>

        <section aria-label="Produits" className="flex min-w-0 flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <ActiveFilters query={effective} universe={universe} category={category} />
            <SortSelect
              value={query.sort ?? (query.q ? "pertinence" : "selection")}
              withRelevance={Boolean(query.q)}
            />
          </div>

          {listing.items.length > 0 ? (
            <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 md:grid-cols-3 xl:grid-cols-4">
              {listing.items.map((p, i) => (
                <li key={p.id}>
                  <ProductCard product={p} priority={i < 4} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyResults query={query} tree={tree} />
          )}

          {listing.pageCount > 1 ? (
            <nav aria-label="Pagination" className="flex items-center justify-center gap-2 pt-4">
              {Array.from({ length: listing.pageCount }, (_, i) => i + 1).map((n) => (
                <Link
                  key={n}
                  href={catalogHref(effective, { page: n })}
                  aria-current={n === listing.page ? "page" : undefined}
                  aria-label={`Page ${n}`}
                  className="tabular grid size-11 place-items-center rounded-full border border-line-strong text-sm aria-[current=page]:border-fg aria-[current=page]:bg-interactive aria-[current=page]:text-on-interactive"
                >
                  {n}
                </Link>
              ))}
            </nav>
          ) : null}
        </section>
      </div>
    </Container>
  );
}

function ActiveFilters({
  query,
  universe,
  category,
}: {
  query: CatalogQuery;
  universe: CategoryNode | undefined;
  category: CategoryNode | undefined;
}) {
  const chips: { label: string; href: string }[] = [];
  if (query.q)
    chips.push({ label: `« ${query.q} »`, href: catalogHref(query, { q: undefined, page: 1 }) });
  if (category)
    chips.push({
      label: category.name,
      href: catalogHref(query, { category: undefined, universe: universe?.slug, page: 1 }),
    });
  else if (universe)
    chips.push({
      label: universe.name,
      href: catalogHref(query, { universe: undefined, page: 1 }),
    });
  if (query.minPrice !== undefined)
    chips.push({
      label: `dès ${formatXof(toXof(query.minPrice))}`,
      href: catalogHref(query, { minPrice: undefined, page: 1 }),
    });
  if (query.maxPrice !== undefined)
    chips.push({
      label: `jusqu'à ${formatXof(toXof(query.maxPrice))}`,
      href: catalogHref(query, { maxPrice: undefined, page: 1 }),
    });
  if (chips.length === 0) return <span />;
  return (
    <ul aria-label="Filtres actifs" className="flex flex-wrap gap-2">
      {chips.map((chip) => (
        <li key={chip.label}>
          <Link
            href={chip.href}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-muted pr-2 pl-3 text-sm hover:bg-line"
          >
            {chip.label}
            <X aria-hidden="true" className="size-3.5" />
            <span className="sr-only">(retirer ce filtre)</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function EmptyResults({ query, tree }: { query: CatalogQuery; tree: CategoryNode[] }) {
  const broader = query.q && (query.universe || query.category || query.minPrice || query.maxPrice);
  return (
    <div className="flex flex-col items-start gap-6 border border-line p-6 sm:p-10">
      <div className="flex flex-col gap-2">
        <h2 className="font-display text-2xl font-medium">Aucun produit ne correspond.</h2>
        <p className="max-w-prose text-fg-muted">
          {query.q
            ? "Vérifie l'orthographe ou essaie un mot plus général (par exemple « chargeur » plutôt qu'une référence)."
            : "Élargis le budget ou retire un filtre."}
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        {broader ? (
          <Link href={catalogHref({ q: query.q })} className={buttonStyles({})}>
            Chercher « {query.q} » dans toute la boutique
          </Link>
        ) : null}
        <Link
          href="/finder"
          className={buttonStyles({ variant: broader ? "secondary" : "primary" })}
        >
          Me faire guider
        </Link>
      </div>
      <div className="flex flex-col gap-3">
        <p className="text-xs font-semibold tracking-wide text-fg-subtle uppercase">
          Parcourir un univers
        </p>
        <ul className="flex flex-wrap gap-2">
          {tree.map((u) => (
            <li key={u.slug}>
              <Link
                href={catalogHref({ universe: u.slug })}
                className={cn(
                  "inline-flex h-11 items-center rounded-full border border-line-strong px-4 text-sm hover:border-fg",
                )}
              >
                {u.name}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function FilterForm({
  query,
  universe,
  category,
  bounds,
  hasFilters,
  className,
}: {
  query: CatalogQuery;
  universe: CategoryNode | undefined;
  category: CategoryNode | undefined;
  bounds: { min: number; max: number } | null;
  hasFilters: boolean;
  className?: string;
}) {
  return (
    <form action="/boutique" className={cn("flex flex-col gap-6", className)}>
      {query.q ? <input type="hidden" name="q" value={query.q} /> : null}
      {query.sort ? <input type="hidden" name="tri" value={query.sort} /> : null}
      {universe ? <input type="hidden" name="univers" value={universe.slug} /> : null}
      {universe && universe.children.length > 1 ? (
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-2 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
            Catégorie
          </legend>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="radio"
              name="categorie"
              value=""
              defaultChecked={!category}
              className="size-4 accent-[var(--color-interactive)]"
            />
            Tout {universe.name}
          </label>
          {universe.children.map((c) => (
            <label key={c.slug} className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="radio"
                name="categorie"
                value={c.slug}
                defaultChecked={category?.slug === c.slug}
                className="size-4 accent-[var(--color-interactive)]"
              />
              <span className="flex-1">{c.name}</span>
              <span className="tabular text-xs text-fg-subtle">{c.productCount}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
          Budget (F CFA)
        </legend>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-xs text-fg-muted">
            Minimum
            <input
              type="number"
              name="min"
              inputMode="numeric"
              min={0}
              step={500}
              defaultValue={query.minPrice}
              placeholder={bounds ? String(bounds.min) : undefined}
              className="tabular h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-[16px] text-fg sm:text-sm"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-fg-muted">
            Maximum
            <input
              type="number"
              name="max"
              inputMode="numeric"
              min={0}
              step={500}
              defaultValue={query.maxPrice}
              placeholder={bounds ? String(bounds.max) : undefined}
              className="tabular h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-[16px] text-fg sm:text-sm"
            />
          </label>
        </div>
        {bounds ? (
          <p className="text-xs text-fg-subtle">
            Prix du catalogue : de {formatXof(toXof(bounds.min))} à {formatXof(toXof(bounds.max))}.
          </p>
        ) : null}
      </fieldset>
      <div className="flex flex-col gap-2">
        <button type="submit" className={buttonStyles({ className: "w-full" })}>
          Appliquer
        </button>
        {hasFilters ? (
          <Link
            href={catalogHref({ q: query.q, sort: query.sort })}
            className={buttonStyles({ variant: "ghost", className: "w-full" })}
          >
            Réinitialiser les filtres
          </Link>
        ) : null}
      </div>
    </form>
  );
}
