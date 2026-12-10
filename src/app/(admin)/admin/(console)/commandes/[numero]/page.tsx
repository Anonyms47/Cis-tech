import { ArrowLeft, MapPin, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { OrderActions, OrderNoteForm } from "@/components/admin/order-actions";
import { OrderAssignment } from "@/components/admin/order-assignment";
import { OrderDocuments } from "@/components/admin/order-documents";
import { ForbiddenNotice, Panel, StatusPill } from "@/components/admin/ui";
import { Badge } from "@/components/ui/badge";
import { ORDER_NUMBER_PATTERN } from "@/features/checkout/server/tracking";
import type { DocumentKind } from "@/features/documents/kinds";
import { listOrderDocuments } from "@/features/documents/server/documents";
import { getAdminOrder, listOrderAssignees } from "@/features/orders/server/admin-orders";
import { availableActions, STAFF_STATUS_LABELS, type Axis } from "@/features/orders/workflow";
import { formatXof } from "@/lib/commerce/money";
import { formatDateTime, formatShortDateTime } from "@/lib/locale/dates";
import { formatPhoneDisplay } from "@/lib/locale/phone";
import { staffPageAccess } from "@/server/auth/staff-page";

type Params = Promise<{ numero: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { numero } = await params;
  return { title: ORDER_NUMBER_PATTERN.test(numero) ? `Commande ${numero}` : "Commande" };
}

const PAYMENT_METHODS: Record<string, string> = {
  cash_on_delivery: "Paiement à la livraison",
  cash: "Espèces",
  wave: "Wave",
  orange_money: "Orange Money",
  bank_transfer: "Virement",
};

const SOURCES: Record<string, string> = {
  storefront: "Boutique en ligne",
  whatsapp_assisted: "WhatsApp (assistée)",
  quick_sale: "Vente rapide",
  assistant: "Assistant",
};

function eventText(
  axis: string,
  to: string,
  nameOf: (userId: string) => string,
  from: string | null = null,
): string {
  if (axis === "creation") return "Demande enregistrée";
  if (axis === "note") return "Note interne";
  if (axis === "assignment") return to === "none" ? "Désaffectée" : `Affectée à ${nameOf(to)}`;
  if (axis === "document") {
    return to === "void"
      ? `Document ${from ?? ""} annulé`
      : from
        ? `Document ${to} émis (remplace ${from})`
        : `Document ${to} émis`;
  }
  const label = STAFF_STATUS_LABELS[axis as Axis]?.[to] ?? to;
  const prefix =
    axis === "payment" ? "Paiement" : axis === "fulfillment" ? "Logistique" : "Commande";
  return `${prefix} : ${label.toLowerCase()}`;
}

export default async function AdminOrderPage({ params }: { params: Params }) {
  const { session, allowed } = await staffPageAccess("orders.read");
  if (!allowed) return <ForbiddenNotice what="les commandes" />;
  const { numero } = await params;
  if (!ORDER_NUMBER_PATTERN.test(numero)) notFound();
  const order = await getAdminOrder(session.userId, numero);
  if (!order) notFound();

  const actions = availableActions(
    order,
    order.rules,
    {
      manage: session.permissions.has("orders.manage"),
      refund: session.permissions.has("payments.refund"),
    },
    order.paymentMethod,
  );
  const canManage = session.permissions.has("orders.manage");
  // Noms résolus par `order_assignees()` (membres actifs) ; un ancien membre reste anonyme.
  const [assignees, documents] = await Promise.all([
    listOrderAssignees(session.userId),
    listOrderDocuments(session.userId, order.id),
  ]);
  // Types émissibles à cette étape (D-048) ; la base applique les mêmes conditions.
  const documentsOpen = order.commercial !== "request" && order.commercial !== "cancelled";
  const availableDocuments: DocumentKind[] = documentsOpen
    ? [
        "preparation",
        ...(order.deliveryFeeStatus === "not_applicable" ? [] : (["delivery_note"] as const)),
        ...(order.payment === "paid" ? (["receipt"] as const) : []),
      ]
    : [];
  const documentsHint =
    order.commercial === "request"
      ? "Les documents sont disponibles une fois la commande confirmée."
      : order.commercial === "cancelled"
        ? "Commande annulée : aucun nouveau document."
        : null;
  const nameOf = (userId: string) =>
    assignees.find((a) => a.userId === userId)?.displayName ?? "Membre de l'équipe";
  const canSeeStock = session.permissions.has("inventory.read");
  const shortage =
    order.commercial === "request" &&
    order.lines.some((line) => line.available !== null && line.available < line.quantity);

  return (
    <div className="px-4 pt-4 sm:px-8 lg:pt-8">
      <Link
        href="/admin/commandes"
        className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-fg-muted hover:text-fg"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Commandes
      </Link>

      <header className="mt-2 mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-medium text-fg sm:text-3xl">
            {order.orderNumber}
          </h1>
          <p className="mt-1 text-fg-muted">
            {formatDateTime(order.placedAt)} · {SOURCES[order.source] ?? order.source}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <StatusPill axis="commercial" value={order.commercial} />
            <StatusPill axis="fulfillment" value={order.fulfillment} />
            <StatusPill axis="payment" value={order.payment} />
            {order.isDemo ? <Badge tone="demo">Commande fictive</Badge> : null}
          </div>
        </div>
        <p className="font-display text-3xl font-medium text-fg tabular-nums">
          {formatXof(order.total)}
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(18rem,2fr)]">
        {/* Les actions viennent en premier sur mobile : c'est ce que l'agent vient faire. */}
        <div className="flex flex-col gap-5 lg:order-2">
          <Panel title="Prochaine étape">
            {shortage ? (
              <p
                className="mb-4 rounded-md bg-warning-bg px-3 py-2 text-sm text-warning"
                role="note"
              >
                Stock disponible insuffisant pour au moins un article : la confirmation sera refusée
                tant que le stock n&apos;est pas ajusté.
              </p>
            ) : null}
            {canManage ? (
              <OrderActions
                orderId={order.id}
                orderNumber={order.orderNumber}
                version={order.version}
                actions={actions}
                isDemo={order.isDemo}
              />
            ) : (
              <p className="text-sm text-fg-muted">
                Consultation seule : votre rôle ne permet pas de modifier les commandes.
              </p>
            )}
          </Panel>

          <Panel title="Suivi">
            <OrderAssignment
              orderId={order.id}
              orderNumber={order.orderNumber}
              version={order.version}
              assignedTo={order.assignedTo}
              assignedName={order.assignedTo ? nameOf(order.assignedTo) : null}
              currentUserId={session.userId}
              assignees={canManage ? assignees : []}
              canManage={canManage}
              frozen={order.commercial === "cancelled" || order.commercial === "closed"}
            />
          </Panel>

          <Panel title="Documents">
            <OrderDocuments
              orderId={order.id}
              orderNumber={order.orderNumber}
              documents={documents}
              available={availableDocuments}
              canManage={canManage}
              unavailableHint={documentsHint}
            />
          </Panel>

          <Panel title="Client">
            <p className="font-medium text-fg">{order.contactName}</p>
            <p className="mt-1 flex items-center gap-2 text-fg tabular-nums">
              <Phone aria-hidden="true" className="size-4 text-fg-muted" />
              {formatPhoneDisplay(order.contactPhone)}
            </p>
            {order.contactEmail ? <p className="mt-1 text-fg-muted">{order.contactEmail}</p> : null}
            {order.isDemo ? (
              <p className="mt-3 text-sm text-fg-muted">
                Coordonnées fictives : aucun appel ni message réel n&apos;est possible en
                démonstration.
              </p>
            ) : null}
          </Panel>

          <Panel title="Livraison">
            <p className="flex items-start gap-2 text-fg">
              <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fg-muted" />
              <span>
                {order.deliveryFeeStatus === "not_applicable"
                  ? "Remise au comptoir, sans livraison"
                  : (order.zoneName ?? "Zone à préciser")}
                {order.address.district ? ` — ${order.address.district}` : ""}
              </span>
            </p>
            <dl className="mt-3 flex flex-col gap-2 text-sm">
              {order.address.landmark ? (
                <div>
                  <dt className="text-fg-muted">Repère</dt>
                  <dd className="text-fg">{order.address.landmark}</dd>
                </div>
              ) : null}
              {order.address.instructions ? (
                <div>
                  <dt className="text-fg-muted">Instructions</dt>
                  <dd className="text-fg">{order.address.instructions}</dd>
                </div>
              ) : null}
              {order.address.secondaryPhone ? (
                <div>
                  <dt className="text-fg-muted">Second numéro</dt>
                  <dd className="text-fg tabular-nums">
                    {formatPhoneDisplay(order.address.secondaryPhone)}
                  </dd>
                </div>
              ) : null}
              {order.address.gps ? (
                <div>
                  <dt className="text-fg-muted">Position partagée</dt>
                  <dd className="text-fg tabular-nums">
                    {order.address.gps.lat.toFixed(5)}, {order.address.gps.lng.toFixed(5)}
                  </dd>
                </div>
              ) : null}
              <div>
                <dt className="text-fg-muted">Paiement</dt>
                <dd className="text-fg">
                  {order.paymentMethod
                    ? (PAYMENT_METHODS[order.paymentMethod] ?? order.paymentMethod)
                    : "—"}
                </dd>
              </div>
            </dl>
            {order.customerNote ? (
              <p className="mt-3 rounded-md bg-surface-muted px-3 py-2 text-sm text-fg">
                <span className="font-medium">Note du client : </span>
                {order.customerNote}
              </p>
            ) : null}
          </Panel>
        </div>

        <div className="flex flex-col gap-5 lg:order-1">
          <Panel title="Articles">
            <ul className="divide-y divide-line">
              {order.lines.map((line) => (
                <li
                  key={line.id}
                  className="flex items-start justify-between gap-4 py-3 first:pt-0"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-fg">{line.productName}</p>
                    <p className="text-sm text-fg-muted">
                      {line.variantName} · {line.sku}
                    </p>
                    {canSeeStock && line.available !== null ? (
                      <p
                        className={
                          line.available < line.quantity && order.commercial === "request"
                            ? "mt-1 text-sm font-medium text-danger"
                            : "mt-1 text-sm text-fg-muted"
                        }
                      >
                        Disponible actuellement : {line.available}
                      </p>
                    ) : null}
                  </div>
                  <div className="text-right whitespace-nowrap">
                    <p className="text-fg tabular-nums">
                      {line.quantity} × {formatXof(line.unitPrice)}
                    </p>
                    <p className="font-medium text-fg tabular-nums">{formatXof(line.lineTotal)}</p>
                  </div>
                </li>
              ))}
            </ul>
            <dl className="mt-4 flex flex-col gap-1.5 border-t border-line pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-fg-muted">Sous-total</dt>
                <dd className="text-fg tabular-nums">{formatXof(order.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-fg-muted">Livraison</dt>
                <dd className="text-fg tabular-nums">
                  {order.deliveryFeeStatus === "not_applicable"
                    ? "Sans objet"
                    : order.deliveryFeeStatus === "to_confirm"
                      ? "À confirmer avec le client"
                      : order.deliveryFeeStatus === "free"
                        ? "Offerte"
                        : formatXof(order.deliveryFee)}
                </dd>
              </div>
              <div className="flex justify-between text-base font-medium">
                <dt className="text-fg">Total</dt>
                <dd className="text-fg tabular-nums">{formatXof(order.total)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-fg-muted">
              Prix et libellés figés au moment de la commande.
            </p>
          </Panel>

          <Panel title="Historique">
            {canManage ? (
              <div className="mb-5">
                <OrderNoteForm orderId={order.id} orderNumber={order.orderNumber} />
              </div>
            ) : null}
            <ol className="flex flex-col gap-4">
              {order.events.map((event) => (
                <li key={event.id} className="relative border-l-2 border-line pl-4">
                  <p className="font-medium text-fg">
                    {eventText(event.axis, event.to, nameOf, event.from)}
                  </p>
                  {event.reason &&
                  event.axis !== "creation" &&
                  !(event.axis === "document" && event.to !== "void") ? (
                    <p
                      className={event.axis === "note" ? "mt-0.5 text-fg" : "mt-0.5 text-fg-muted"}
                    >
                      {event.axis === "note" ? event.reason : `Motif : ${event.reason}`}
                    </p>
                  ) : null}
                  <p className="mt-0.5 text-sm text-fg-muted">
                    {formatShortDateTime(event.at)}
                    {event.actor
                      ? ` · ${event.actor}`
                      : event.axis === "creation"
                        ? order.source === "storefront"
                          ? " · Client"
                          : " · Équipe"
                        : ""}
                  </p>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>
    </div>
  );
}
