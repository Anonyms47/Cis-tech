import { ArrowRight, PackageX, UserRound, UsersRound } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";

import { Panel, PageHeader } from "@/components/admin/ui";
import { getStockSummary, type StockSummary } from "@/features/inventory/server/stock";
import { getDashboardOrders, type DashboardOrders } from "@/features/orders/server/admin-orders";
import { ACTIVE_QUEUES, queueByKey } from "@/features/orders/workflow";
import { formatXof } from "@/lib/commerce/money";
import { formatAge, formatShortDateTime } from "@/lib/locale/dates";
import { cn } from "@/lib/utils/cn";
import { requireStaffSession } from "@/server/auth/staff-page";

export const metadata: Metadata = { title: "Vue d'ensemble" };

/**
 * Tableau de bord par rôle (AD-01) : actions prioritaires AVANT les chiffres.
 * Chaque compteur ouvre la liste filtrée correspondante.
 */
export default async function AdminOverviewPage() {
  const session = await requireStaffSession();
  const canOrders = session.permissions.has("orders.read");
  const canStock = session.permissions.has("inventory.read");
  const [orders, stock] = await Promise.all([
    canOrders ? getDashboardOrders(session.userId) : Promise.resolve(null),
    canStock ? getStockSummary(session.userId) : Promise.resolve(null),
  ]);
  const now = new Date();

  return (
    <>
      <PageHeader
        title="Vue d'ensemble"
        description={
          orders
            ? summarize(orders)
            : "Votre rôle n'a pas accès aux commandes. Les modules disponibles figurent dans le menu."
        }
      />
      <div className="grid grid-cols-1 gap-5 px-4 sm:px-8 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {orders ? (
          <div className="flex min-w-0 flex-col gap-5">
            <QueueGrid orders={orders} />
            <Panel
              title="Demandes en attente de rappel"
              action={
                orders.counts["a-confirmer"] > 5 ? (
                  <Link
                    href={"/admin/commandes?file=a-confirmer" as Route}
                    className="text-sm font-medium text-link underline-offset-4 hover:underline"
                  >
                    Tout voir
                  </Link>
                ) : null
              }
            >
              {orders.oldestRequests.length === 0 ? (
                <p className="text-fg-muted">Aucune demande en attente. Tout est à jour.</p>
              ) : (
                <ul className="-mx-2 divide-y divide-line">
                  {orders.oldestRequests.map((order) => (
                    <li key={order.id}>
                      <Link
                        href={`/admin/commandes/${order.orderNumber}` as Route}
                        className="flex min-h-14 items-center gap-3 rounded-md px-2 py-3 hover:bg-surface-muted"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-fg">{order.contactName}</p>
                          <p className="truncate text-sm text-fg-muted">
                            {order.orderNumber} · {order.itemCount} article
                            {order.itemCount > 1 ? "s" : ""} · {order.zoneName ?? "Zone à préciser"}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-medium text-fg tabular-nums">
                            {formatXof(order.total)}
                          </p>
                          <p
                            className="text-sm text-fg-muted"
                            title={formatShortDateTime(order.placedAt)}
                          >
                            {formatAge(order.placedAt, now)}
                          </p>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        ) : null}

        <div className="flex min-w-0 flex-col gap-5">
          {orders ? <AssignmentPanel orders={orders} /> : null}
          {stock ? <StockPanel stock={stock} /> : null}
          {orders ? (
            <Panel title="Aujourd'hui">
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-8 gap-y-4">
                <div>
                  <dt className="text-sm text-fg-muted">Commandes reçues</dt>
                  <dd className="mt-1 font-display text-3xl font-medium text-fg tabular-nums">
                    {orders.today.count}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-fg-muted">Montant (hors annulées)</dt>
                  <dd className="mt-1 font-display text-2xl font-medium text-balance text-fg tabular-nums sm:text-3xl">
                    {formatXof(orders.today.total)}
                  </dd>
                </div>
              </dl>
              <p className="mt-4 text-sm text-fg-muted">
                Montants des commandes, livraison incluse lorsqu&apos;elle est connue. Ce n&apos;est
                pas un chiffre d&apos;affaires encaissé.
              </p>
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}

function summarize(orders: DashboardOrders): string {
  const toConfirm = orders.counts["a-confirmer"];
  const toPrepare = orders.counts["a-preparer"] + orders.counts.pretes;
  const parts: string[] = [];
  if (toConfirm > 0) parts.push(`${toConfirm} demande${toConfirm > 1 ? "s" : ""} à confirmer`);
  if (toPrepare > 0)
    parts.push(`${toPrepare} commande${toPrepare > 1 ? "s" : ""} à préparer ou expédier`);
  if (orders.counts.incidents > 0) {
    parts.push(`${orders.counts.incidents} incident${orders.counts.incidents > 1 ? "s" : ""}`);
  }
  return parts.length === 0 ? "Aucune action en attente." : `À traiter : ${parts.join(", ")}.`;
}

function QueueGrid({ orders }: { orders: DashboardOrders }) {
  return (
    <section aria-labelledby="files-titre">
      <h2 id="files-titre" className="sr-only">
        Files de travail
      </h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {ACTIVE_QUEUES.map((key) => {
          const queue = queueByKey(key);
          const count = orders.counts[key];
          const urgent = count > 0 && (key === "a-confirmer" || key === "incidents");
          return (
            <li key={key}>
              <Link
                href={`/admin/commandes?file=${key}` as Route}
                className={cn(
                  "group flex h-full min-h-28 flex-col justify-between gap-3 rounded-xl p-4 shadow-xs transition-colors",
                  urgent
                    ? "bg-surface-inverse text-fg-inverse hover:opacity-95"
                    : "bg-surface text-fg hover:bg-surface-raised",
                )}
              >
                <span className="flex items-start justify-between gap-2 text-sm font-medium">
                  {queue.label}
                  <ArrowRight
                    aria-hidden="true"
                    className="size-4 shrink-0 opacity-60 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                  />
                </span>
                <span className="font-display text-4xl font-medium tabular-nums">{count}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Répartition du suivi (D-046) : commandes en cours, hors annulées et clôturées. */
function AssignmentPanel({ orders }: { orders: DashboardOrders }) {
  const items = [
    {
      href: "/admin/commandes?suivi=moi",
      label: "Mes commandes en cours",
      count: orders.assignment.mine,
      Icon: UserRound,
    },
    {
      href: "/admin/commandes?suivi=libre",
      label: "En cours sans responsable",
      count: orders.assignment.unassigned,
      Icon: UsersRound,
    },
  ];
  return (
    <Panel title="Suivi">
      <ul className="flex flex-col gap-2">
        {items.map(({ href, label, count, Icon }) => (
          <li key={href}>
            <Link
              href={href as Route}
              className="flex min-h-14 items-center gap-3 rounded-lg bg-surface-muted px-4 py-3 hover:bg-surface-raised"
            >
              <Icon aria-hidden="true" className="size-5 text-fg-muted" />
              <span className="flex-1 font-medium text-fg">{label}</span>
              <span className="font-display text-2xl font-medium text-fg tabular-nums">
                {count}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function StockPanel({ stock }: { stock: StockSummary }) {
  return (
    <Panel
      title="Stock"
      action={
        <Link
          href="/admin/stock"
          className="text-sm font-medium text-link underline-offset-4 hover:underline"
        >
          Ouvrir
        </Link>
      }
    >
      <Link
        href={"/admin/stock?filtre=ruptures" as Route}
        className="flex min-h-14 items-center gap-3 rounded-lg bg-surface-muted px-4 py-3 hover:bg-surface-raised"
      >
        <PackageX aria-hidden="true" className="size-5 text-fg-muted" />
        <span className="flex-1 font-medium text-fg">Articles en rupture</span>
        <span className="font-display text-2xl font-medium text-fg tabular-nums">
          {stock.outOfStock}
        </span>
      </Link>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-fg-muted">Stock faible</dt>
          <dd className="mt-0.5 font-medium text-fg">
            {stock.low === null ? "Seuil non défini" : stock.low}
          </dd>
        </div>
        <div>
          <dt className="text-fg-muted">En quarantaine</dt>
          <dd className="mt-0.5 font-medium text-fg tabular-nums">{stock.quarantine}</dd>
        </div>
      </dl>
      {stock.demoQuantities ? (
        <p className="mt-4 rounded-md bg-demo px-3 py-2 text-sm text-on-demo">
          Quantités fictives de démonstration : le stock réel de CIS-TECH n&apos;est pas connu.
        </p>
      ) : null}
      {stock.threshold === null ? (
        <p className="mt-3 text-sm text-fg-muted">
          Le seuil de stock faible est un paramètre commercial encore à fournir par CIS-TECH.
        </p>
      ) : null}
    </Panel>
  );
}
