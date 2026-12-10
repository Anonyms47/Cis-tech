import { Search } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";

import { StockAdjustButton } from "@/components/admin/stock-adjust";
import { ForbiddenNotice, PageHeader } from "@/components/admin/ui";
import { listStock, STOCK_PAGE_SIZE, type StockRow } from "@/features/inventory/server/stock";
import {
  parseStockFilter,
  STOCK_FILTERS,
  type StockFilter,
} from "@/features/inventory/stock-rules";
import { cn } from "@/lib/utils/cn";
import { staffPageAccess } from "@/server/auth/staff-page";

export const metadata: Metadata = { title: "Stock" };

type Search = Promise<{
  filtre?: string | string[];
  q?: string | string[];
  page?: string | string[];
}>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

function href(filter: StockFilter, q: string | null, page = 1): Route {
  const search = new URLSearchParams();
  if (filter !== "tous") search.set("filtre", filter);
  if (q) search.set("q", q);
  if (page > 1) search.set("page", String(page));
  const query = search.toString();
  return (query ? `/admin/stock?${query}` : "/admin/stock") as Route;
}

export default async function AdminStockPage({ searchParams }: { searchParams: Search }) {
  const { session, allowed } = await staffPageAccess("inventory.read");
  if (!allowed) return <ForbiddenNotice what="le stock" />;
  const raw = await searchParams;
  const filter = parseStockFilter(first(raw.filtre));
  const q = first(raw.q)?.trim().slice(0, 80) || null;
  const page = Math.max(1, Math.min(500, Number.parseInt(first(raw.page) ?? "1", 10) || 1));
  const { rows, total, threshold } = await listStock(session.userId, { filter, q, page });
  const canAdjust = session.permissions.has("inventory.adjust");
  const pages = Math.max(1, Math.ceil(total / STOCK_PAGE_SIZE));
  const demo = rows.some((row) => row.isDemo);

  return (
    <>
      <PageHeader
        title="Stock"
        description="Physique, réservé par les commandes confirmées, et disponible à la vente. Les sorties liées aux commandes sont automatiques."
      />
      <div className="px-4 sm:px-8">
        {demo ? (
          <p className="mb-4 rounded-md bg-demo px-4 py-2.5 text-sm text-on-demo">
            Quantités fictives de démonstration : le stock réel de CIS-TECH n&apos;est pas connu.
          </p>
        ) : null}

        <form role="search" action="/admin/stock" className="mb-4 flex gap-2">
          {filter !== "tous" ? <input type="hidden" name="filtre" value={filter} /> : null}
          <label htmlFor="recherche-stock" className="sr-only">
            Rechercher un article
          </label>
          <div className="relative flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted"
            />
            <input
              id="recherche-stock"
              name="q"
              type="search"
              defaultValue={q ?? ""}
              placeholder="Produit, variante ou SKU"
              className="h-11 w-full rounded-md border border-line-strong bg-surface pr-3 pl-9 text-base text-fg placeholder:text-fg-subtle"
            />
          </div>
          <button
            type="submit"
            className="h-11 rounded-md bg-interactive px-4 text-sm font-medium text-on-interactive hover:bg-interactive-hover"
          >
            Rechercher
          </button>
        </form>

        <nav
          aria-label="Filtres du stock"
          className="-mx-4 mb-5 overflow-x-auto px-4 sm:-mx-8 sm:px-8"
        >
          <ul className="flex w-max gap-2">
            {STOCK_FILTERS.map((item) => (
              <li key={item.key}>
                <Link
                  href={href(item.key, q)}
                  aria-current={filter === item.key ? "page" : undefined}
                  className={cn(
                    "flex h-10 items-center rounded-full px-4 text-sm font-medium whitespace-nowrap",
                    filter === item.key
                      ? "bg-interactive text-on-interactive"
                      : "bg-surface text-fg ring-1 ring-line ring-inset hover:ring-line-strong",
                  )}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {filter === "faible" && threshold === null ? (
          <p className="mb-4 rounded-md bg-warning-bg px-4 py-2.5 text-sm text-warning">
            Aucun seuil de stock faible n&apos;est défini : c&apos;est un paramètre commercial que
            CIS-TECH doit fournir. Seules les ruptures sont signalées en attendant.
          </p>
        ) : null}

        <p className="mb-3 text-sm text-fg-muted" aria-live="polite">
          {total === 0 ? "Aucun article ne correspond." : `${total} article${total > 1 ? "s" : ""}`}
        </p>

        {rows.length > 0 ? (
          <div className="relative overflow-x-auto rounded-xl bg-surface shadow-xs">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <caption className="sr-only">Niveaux de stock par article</caption>
              <thead className="border-b border-line text-fg-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Article
                  </th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">
                    Physique
                  </th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">
                    Réservé
                  </th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">
                    Disponible
                  </th>
                  {canAdjust ? (
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      <span className="sr-only">Actions</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((row) => (
                  <StockLine key={row.variantId} row={row} canAdjust={canAdjust} />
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
                href={href(filter, q, page - 1)}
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
                href={href(filter, q, page + 1)}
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

function StockLine({ row, canAdjust }: { row: StockRow; canAdjust: boolean }) {
  const out = row.available <= 0;
  const label =
    row.variantName === "Standard" ? row.productName : `${row.productName} — ${row.variantName}`;
  return (
    <tr className="hover:bg-surface-muted">
      <th scope="row" className="px-4 py-3 text-left align-middle font-normal">
        <span className="block font-medium text-fg">{row.productName}</span>
        <span className="block text-fg-muted">
          {row.variantName} · {row.sku}
        </span>
        {row.quarantine > 0 || row.inTransit > 0 ? (
          <span className="mt-0.5 block text-xs text-fg-muted">
            {row.inTransit > 0 ? `${row.inTransit} chez le livreur` : ""}
            {row.inTransit > 0 && row.quarantine > 0 ? " · " : ""}
            {row.quarantine > 0 ? `${row.quarantine} en quarantaine` : ""}
          </span>
        ) : null}
      </th>
      <td className="px-3 py-3 text-right text-fg tabular-nums">{row.onHand}</td>
      <td className="px-3 py-3 text-right text-fg tabular-nums">{row.reserved}</td>
      <td className="px-3 py-3 text-right tabular-nums">
        <span className={out ? "font-semibold text-danger" : "font-medium text-fg"}>
          {row.available}
        </span>
        {out ? <span className="block text-xs font-medium text-danger">Rupture</span> : null}
      </td>
      {canAdjust ? (
        <td className="px-4 py-3 text-right">
          <StockAdjustButton
            variantId={row.variantId}
            label={label}
            available={row.available}
            reserved={row.reserved}
          />
        </td>
      ) : null}
    </tr>
  );
}
