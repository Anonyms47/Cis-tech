import { Download, FileUp, Plus, Search, Smartphone, Tags } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";

import { ProductStatusPill } from "@/components/admin/catalog/status-pill";
import { ForbiddenNotice, PageHeader } from "@/components/admin/ui";
import { Badge } from "@/components/ui/badge";
import { ButtonLink, buttonStyles } from "@/components/ui/button";
import {
  CATALOG_FILTER_LABELS,
  CATALOG_FILTERS,
  type CatalogFilter,
  parseCatalogFilter,
} from "@/features/catalog/admin-rules";
import {
  type AdminProductRow,
  CATALOG_ADMIN_PAGE_SIZE,
  listAdminProducts,
  listCategoryOptions,
} from "@/features/catalog/server/admin-catalog";
import { formatXof, toXof } from "@/lib/commerce/money";
import { formatShortDateTime } from "@/lib/locale/dates";
import { cn } from "@/lib/utils/cn";
import { staffPageAccess } from "@/server/auth/staff-page";

export const metadata: Metadata = { title: "Catalogue" };

type Search = Promise<{
  statut?: string | string[];
  categorie?: string | string[];
  q?: string | string[];
  page?: string | string[];
}>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function href(filter: CatalogFilter, categoryId: string | null, q: string | null, page = 1): Route {
  const search = new URLSearchParams();
  if (filter !== "tous") search.set("statut", filter);
  if (categoryId) search.set("categorie", categoryId);
  if (q) search.set("q", q);
  if (page > 1) search.set("page", String(page));
  const query = search.toString();
  return (query ? `/admin/catalogue?${query}` : "/admin/catalogue") as Route;
}

export default async function AdminCatalogPage({ searchParams }: { searchParams: Search }) {
  const { session, allowed } = await staffPageAccess("catalog.read");
  if (!allowed) return <ForbiddenNotice what="le catalogue" />;
  const raw = await searchParams;
  const filter = parseCatalogFilter(first(raw.statut));
  const categoryParam = first(raw.categorie) ?? "";
  const categoryId = UUID.test(categoryParam) ? categoryParam : null;
  const q = first(raw.q)?.trim().slice(0, 80) || null;
  const exportHref = `/admin/catalogue/export${href(filter, categoryId, q).slice("/admin/catalogue".length)}`;
  const page = Math.max(1, Math.min(500, Number.parseInt(first(raw.page) ?? "1", 10) || 1));
  const [{ rows, total, counts }, categories] = await Promise.all([
    listAdminProducts(session.userId, { filter, categoryId, q, page }),
    listCategoryOptions(session.userId),
  ]);
  const canWrite = session.permissions.has("catalog.write");
  const pages = Math.max(1, Math.ceil(total / CATALOG_ADMIN_PAGE_SIZE));

  return (
    <>
      <PageHeader
        title="Catalogue"
        description="Produits relevés sur le site officiel et brouillons de l'équipe. Toute création est fictive en démonstration."
        actions={
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/admin/catalogue/marques" variant="secondary">
              <Tags aria-hidden="true" className="size-4" />
              Marques
            </ButtonLink>
            <ButtonLink href="/admin/catalogue/appareils" variant="secondary">
              <Smartphone aria-hidden="true" className="size-4" />
              Appareils
            </ButtonLink>
            {/* Lien direct (pas de navigation client) : fichier servi par une route privée. */}
            <a href={exportHref} download className={buttonStyles({ variant: "secondary" })}>
              <Download aria-hidden="true" className="size-4" />
              Exporter
            </a>
            {canWrite ? (
              <>
                <ButtonLink href="/admin/catalogue/import" variant="secondary">
                  <FileUp aria-hidden="true" className="size-4" />
                  Importer
                </ButtonLink>
                <ButtonLink href="/admin/catalogue/nouveau">
                  <Plus aria-hidden="true" className="size-4" />
                  Nouveau produit
                </ButtonLink>
              </>
            ) : null}
          </div>
        }
      />
      <div className="px-4 sm:px-8">
        <form
          role="search"
          action="/admin/catalogue"
          className="mb-4 flex flex-col gap-2 sm:flex-row"
        >
          {filter !== "tous" ? <input type="hidden" name="statut" value={filter} /> : null}
          <label htmlFor="recherche-catalogue" className="sr-only">
            Rechercher un produit
          </label>
          <div className="relative flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted"
            />
            <input
              id="recherche-catalogue"
              name="q"
              type="search"
              defaultValue={q ?? ""}
              placeholder="Nom ou SKU"
              className="h-11 w-full rounded-md border border-line-strong bg-surface pr-3 pl-9 text-base text-fg placeholder:text-fg-subtle"
            />
          </div>
          <label htmlFor="categorie-catalogue" className="sr-only">
            Catégorie
          </label>
          <select
            id="categorie-catalogue"
            name="categorie"
            defaultValue={categoryId ?? ""}
            className="h-11 rounded-md border border-line-strong bg-surface px-3 text-base text-fg sm:w-56"
          >
            <option value="">Toutes les catégories</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.universe ? `${category.universe} › ` : ""}
                {category.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="h-11 rounded-md bg-interactive px-4 text-sm font-medium text-on-interactive hover:bg-interactive-hover"
          >
            Filtrer
          </button>
        </form>

        <nav
          aria-label="Statut des produits"
          className="-mx-4 mb-5 overflow-x-auto px-4 sm:-mx-8 sm:px-8"
        >
          <ul className="flex w-max gap-2">
            {CATALOG_FILTERS.map((key) => (
              <li key={key}>
                <Link
                  href={href(key, categoryId, q)}
                  aria-current={filter === key ? "page" : undefined}
                  className={cn(
                    "flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium whitespace-nowrap",
                    filter === key
                      ? "bg-interactive text-on-interactive"
                      : "bg-surface text-fg ring-1 ring-line ring-inset hover:ring-line-strong",
                  )}
                >
                  {CATALOG_FILTER_LABELS[key]}
                  <span className="tabular-nums opacity-80">{counts[key]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <p className="mb-3 text-sm text-fg-muted" aria-live="polite">
          {total === 0 ? "Aucun produit ne correspond." : `${total} produit${total > 1 ? "s" : ""}`}
        </p>

        {rows.length > 0 ? (
          <div className="relative overflow-x-auto rounded-xl bg-surface shadow-xs">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <caption className="sr-only">Produits du catalogue</caption>
              <thead className="border-b border-line text-fg-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Produit
                  </th>
                  <th scope="col" className="px-3 py-3 font-medium">
                    Catégorie
                  </th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">
                    Prix
                  </th>
                  <th scope="col" className="px-3 py-3 font-medium">
                    Statut
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Modifié
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((row) => (
                  <ProductLine key={row.id} row={row} />
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {pages > 1 ? (
          <nav
            aria-label="Pagination"
            className="mt-5 flex items-center justify-between gap-3 text-sm"
          >
            {page > 1 ? (
              <Link
                href={href(filter, categoryId, q, page - 1)}
                className="flex h-11 items-center px-3 font-medium text-fg"
              >
                Page précédente
              </Link>
            ) : (
              <span />
            )}
            <span className="text-fg-muted">
              Page {page} sur {pages}
            </span>
            {page < pages ? (
              <Link
                href={href(filter, categoryId, q, page + 1)}
                className="flex h-11 items-center px-3 font-medium text-fg"
              >
                Page suivante
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </div>
    </>
  );
}

function priceRange(row: AdminProductRow): string {
  if (row.priceMin === null || row.priceMax === null) return "—";
  return row.priceMin === row.priceMax
    ? formatXof(toXof(row.priceMin))
    : `${formatXof(toXof(row.priceMin))} – ${formatXof(toXof(row.priceMax))}`;
}

function productMeta(row: AdminProductRow): string {
  const parts = [`${row.activeVariants} variante${row.activeVariants > 1 ? "s" : ""}`];
  if (row.imageCount === 0) parts.push("sans photo");
  if (row.observed) parts.push(row.edited ? "relevé, modifié" : "relevé");
  return parts.join(" · ");
}

function ProductLine({ row }: { row: AdminProductRow }) {
  return (
    <tr className="relative hover:bg-surface-muted">
      <th scope="row" className="px-4 py-3 text-left align-middle font-normal">
        <Link
          href={`/admin/catalogue/${row.id}` as Route}
          className="font-medium text-fg after:absolute after:inset-0 after:content-['']"
        >
          {row.name}
        </Link>
        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
          {row.isDemo ? <Badge tone="demo">Fictif</Badge> : null}
          <span>{productMeta(row)}</span>
        </span>
      </th>
      <td className="px-3 py-3 text-fg-muted">
        {row.categoryName ?? <span className="italic">Sans catégorie</span>}
      </td>
      <td className="px-3 py-3 text-right whitespace-nowrap text-fg tabular-nums">
        {priceRange(row)}
      </td>
      <td className="px-3 py-3">
        <ProductStatusPill status={row.status} />
      </td>
      <td className="px-4 py-3 whitespace-nowrap text-fg-muted">
        {formatShortDateTime(row.updatedAt)}
      </td>
    </tr>
  );
}
