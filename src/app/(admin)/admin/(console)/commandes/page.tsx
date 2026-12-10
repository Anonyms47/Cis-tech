import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";

import { ForbiddenNotice, PageHeader, StatusPill } from "@/components/admin/ui";
import { Badge } from "@/components/ui/badge";
import {
  countOrdersByQueue,
  listAdminOrders,
  ORDERS_PAGE_SIZE,
} from "@/features/orders/server/admin-orders";
import { isQueueKey, ORDER_QUEUES, type QueueKey } from "@/features/orders/workflow";
import { formatXof } from "@/lib/commerce/money";
import { formatShortDateTime } from "@/lib/locale/dates";
import { formatPhoneDisplay } from "@/lib/locale/phone";
import { cn } from "@/lib/utils/cn";
import { staffPageAccess } from "@/server/auth/staff-page";

export const metadata: Metadata = { title: "Commandes" };

type Search = Promise<{
  file?: string | string[];
  q?: string | string[];
  page?: string | string[];
}>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function href(params: { file: QueueKey | null; q: string | null; page?: number }): Route {
  const search = new URLSearchParams();
  if (params.file) search.set("file", params.file);
  if (params.q) search.set("q", params.q);
  if (params.page && params.page > 1) search.set("page", String(params.page));
  const query = search.toString();
  return (query ? `/admin/commandes?${query}` : "/admin/commandes") as Route;
}

export default async function AdminOrdersPage({ searchParams }: { searchParams: Search }) {
  const { session, allowed } = await staffPageAccess("orders.read");
  if (!allowed) return <ForbiddenNotice what="les commandes" />;

  const raw = await searchParams;
  const fileParam = first(raw.file);
  const file = isQueueKey(fileParam) ? fileParam : null;
  const q = first(raw.q)?.trim().slice(0, 80) || null;
  const page = Math.max(1, Math.min(500, Number.parseInt(first(raw.page) ?? "1", 10) || 1));

  const [{ rows, total }, counts] = await Promise.all([
    listAdminOrders(session.userId, { queue: file, q, page }),
    countOrdersByQueue(session.userId),
  ]);
  const pages = Math.max(1, Math.ceil(total / ORDERS_PAGE_SIZE));
  const current = file ? ORDER_QUEUES.find((queue) => queue.key === file) : null;

  return (
    <>
      <PageHeader
        title="Commandes"
        description={current ? current.hint : "Toutes les commandes, les plus récentes en premier."}
      />

      <div className="px-4 sm:px-8">
        <form role="search" action="/admin/commandes" className="mb-4 flex gap-2">
          {file ? <input type="hidden" name="file" value={file} /> : null}
          <label htmlFor="recherche-commandes" className="sr-only">
            Rechercher une commande
          </label>
          <div className="relative flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted"
            />
            <input
              id="recherche-commandes"
              name="q"
              type="search"
              defaultValue={q ?? ""}
              placeholder="Référence, nom ou téléphone"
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
          aria-label="Files de commandes"
          className="-mx-4 mb-5 overflow-x-auto px-4 sm:-mx-8 sm:px-8"
        >
          <ul className="flex w-max gap-2">
            <li>
              <QueueTab label="Toutes" active={file === null} href={href({ file: null, q })} />
            </li>
            {ORDER_QUEUES.map((queue) => (
              <li key={queue.key}>
                <QueueTab
                  label={queue.label}
                  count={counts[queue.key]}
                  active={file === queue.key}
                  href={href({ file: queue.key, q })}
                />
              </li>
            ))}
          </ul>
        </nav>

        <p className="mb-3 text-sm text-fg-muted" aria-live="polite">
          {total === 0
            ? "Aucune commande ne correspond."
            : `${total} commande${total > 1 ? "s" : ""}${q ? ` pour « ${q} »` : ""}`}
        </p>

        {rows.length > 0 ? (
          <>
            {/* Mobile : cartes tactiles */}
            <ul className="flex flex-col gap-3 md:hidden">
              {rows.map((order) => (
                <li key={order.id}>
                  <Link
                    href={`/admin/commandes/${order.orderNumber}` as Route}
                    className="block rounded-xl bg-surface p-4 shadow-xs active:bg-surface-raised"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-fg">{order.contactName}</p>
                        <p className="text-sm text-fg-muted">
                          {order.orderNumber} · {formatShortDateTime(order.placedAt)}
                        </p>
                      </div>
                      <p className="font-medium text-fg tabular-nums">{formatXof(order.total)}</p>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <StatusPill axis="commercial" value={order.commercial} />
                      {order.commercial !== "request" && order.commercial !== "cancelled" ? (
                        <StatusPill axis="fulfillment" value={order.fulfillment} />
                      ) : null}
                      <StatusPill axis="payment" value={order.payment} />
                      {order.isDemo ? <Badge tone="demo">Démo</Badge> : null}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>

            {/* Bureau : tableau, défilement horizontal local si besoin */}
            <div className="relative hidden overflow-x-auto rounded-xl bg-surface shadow-xs md:block">
              <table className="w-full min-w-[52rem] text-left text-sm">
                <caption className="sr-only">
                  Liste des commandes{current ? ` — ${current.label}` : ""}
                </caption>
                <thead className="border-b border-line text-fg-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Commande
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Client
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Livraison
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      États
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      Montant
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((order) => (
                    <tr key={order.id} className="hover:bg-surface-muted">
                      <td className="px-4 py-3 align-top">
                        <Link
                          href={`/admin/commandes/${order.orderNumber}` as Route}
                          className="font-medium text-fg underline-offset-4 hover:underline"
                        >
                          {order.orderNumber}
                        </Link>
                        <p className="text-fg-muted">{formatShortDateTime(order.placedAt)}</p>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <p className="text-fg">{order.contactName}</p>
                        <p className="text-fg-muted tabular-nums">
                          {formatPhoneDisplay(order.contactPhone)}
                        </p>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <p className="text-fg">{order.zoneName ?? "—"}</p>
                        <p className="text-fg-muted">{order.district ?? ""}</p>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-wrap gap-1.5">
                          <StatusPill axis="commercial" value={order.commercial} />
                          {order.commercial !== "request" && order.commercial !== "cancelled" ? (
                            <StatusPill axis="fulfillment" value={order.fulfillment} />
                          ) : null}
                          <StatusPill axis="payment" value={order.payment} />
                          {order.isDemo ? <Badge tone="demo">Démo</Badge> : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right align-top">
                        <p className="font-medium text-fg tabular-nums">{formatXof(order.total)}</p>
                        <p className="text-fg-muted">
                          {order.itemCount} article{order.itemCount > 1 ? "s" : ""}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="rounded-xl bg-surface p-8 text-center text-fg-muted">
            {q || file ? (
              <>
                Aucun résultat.{" "}
                <Link href="/admin/commandes" className="font-medium text-link underline">
                  Voir toutes les commandes
                </Link>
              </>
            ) : (
              "Aucune commande pour le moment. Les commandes passées sur la boutique apparaîtront ici."
            )}
          </div>
        )}

        {pages > 1 ? (
          <nav aria-label="Pagination" className="mt-5 flex items-center justify-between gap-3">
            <PageLink
              disabled={page <= 1}
              href={href({ file, q, page: page - 1 })}
              direction="prev"
            />
            <span className="text-sm text-fg-muted">
              Page {page} sur {pages}
            </span>
            <PageLink
              disabled={page >= pages}
              href={href({ file, q, page: page + 1 })}
              direction="next"
            />
          </nav>
        ) : null}
      </div>
    </>
  );
}

function QueueTab({
  label,
  count,
  active,
  href: target,
}: {
  label: string;
  count?: number;
  active: boolean;
  href: Route;
}) {
  return (
    <Link
      href={target}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors",
        active
          ? "bg-interactive text-on-interactive"
          : "bg-surface text-fg ring-1 ring-line ring-inset hover:ring-line-strong",
      )}
    >
      {label}
      {count !== undefined ? <span className="tabular-nums opacity-80">{count}</span> : null}
    </Link>
  );
}

function PageLink({
  href: target,
  disabled,
  direction,
}: {
  href: Route;
  disabled: boolean;
  direction: "prev" | "next";
}) {
  const label = direction === "prev" ? "Page précédente" : "Page suivante";
  const Icon = direction === "prev" ? ChevronLeft : ChevronRight;
  if (disabled) {
    return (
      <span
        aria-disabled="true"
        className="flex h-11 items-center gap-1 px-3 text-sm text-disabled-fg"
      >
        <Icon aria-hidden="true" className="size-4" />
        {label}
      </span>
    );
  }
  return (
    <Link
      href={target}
      className="flex h-11 items-center gap-1 rounded-md px-3 text-sm font-medium text-fg hover:bg-surface"
    >
      {direction === "prev" ? <Icon aria-hidden="true" className="size-4" /> : null}
      {label}
      {direction === "next" ? <Icon aria-hidden="true" className="size-4" /> : null}
    </Link>
  );
}
