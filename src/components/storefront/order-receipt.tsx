import { Check } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { TrackedOrder } from "@/features/checkout/server/tracking";
import {
  COMMERCIAL_LABELS,
  eventLabel,
  FULFILLMENT_LABELS,
  PAYMENT_LABELS,
  TRACKING_STEPS,
  trackingProgress,
} from "@/features/checkout/status-labels";
import { formatXof } from "@/lib/commerce/money";
import { formatDateTime } from "@/lib/locale/dates";
import { cn } from "@/lib/utils/cn";

/** Détail d'une commande (confirmation et suivi) : uniquement des données figées en base. */
export function OrderReceipt({ order }: { order: TrackedOrder }) {
  const progress = trackingProgress(order.commercial, order.fulfillment);
  const cancelled = order.commercial === "cancelled";
  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="order-status" className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="order-status" className="font-display text-xl font-semibold">
            {COMMERCIAL_LABELS[order.commercial] ?? order.commercial}
          </h2>
          {order.isDemo ? <Badge tone="demo">Commande fictive</Badge> : null}
        </div>
        {!cancelled ? (
          <ol className="grid grid-cols-5 gap-1.5" aria-label="Avancement">
            {TRACKING_STEPS.map((step, index) => {
              const done = index <= progress;
              return (
                <li
                  key={step.key}
                  aria-current={index === progress ? "step" : undefined}
                  className="flex flex-col gap-2"
                >
                  <span
                    className={cn("h-1", done ? "bg-interactive" : "bg-line")}
                    aria-hidden="true"
                  />
                  <span
                    className={cn(
                      "text-xs sm:text-sm",
                      done ? "font-semibold text-fg" : "text-fg-muted",
                    )}
                  >
                    {step.label}
                    {done ? <span className="sr-only"> (atteinte)</span> : null}
                  </span>
                </li>
              );
            })}
          </ol>
        ) : null}
        <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-fg-muted">Préparation</dt>
            <dd className="font-medium">
              {FULFILLMENT_LABELS[order.fulfillment] ?? order.fulfillment}
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted">Paiement</dt>
            <dd className="font-medium">
              {PAYMENT_LABELS[order.payment] ?? order.payment}
              {order.isDemo ? " (simulé)" : ""}
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted">Livraison</dt>
            <dd className="font-medium">
              {[order.zoneName, order.district].filter(Boolean).join(" · ") || "—"}
            </dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="order-lines" className="flex flex-col gap-4">
        <h2 id="order-lines" className="font-display text-xl font-semibold">
          Articles
        </h2>
        <ul className="divide-y divide-line border-y border-line">
          {order.lines.map((line, index) => (
            <li key={index} className="flex items-start justify-between gap-4 py-4 text-sm">
              <span>
                <span className="font-medium">{line.productName}</span>
                {line.variantName && line.variantName !== "Standard" ? (
                  <span className="block text-fg-muted">{line.variantName}</span>
                ) : null}
                <span className="tabular block text-fg-muted">
                  {line.quantity} × {formatXof(line.unitPrice)}
                </span>
              </span>
              <span className="tabular font-semibold">{formatXof(line.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <dl className="ml-auto flex w-full max-w-sm flex-col gap-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-fg-muted">Sous-total</dt>
            <dd className="tabular">{formatXof(order.subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-fg-muted">Livraison</dt>
            <dd className="tabular">
              {order.deliveryFeeStatus === "to_confirm"
                ? "À confirmer"
                : order.deliveryFeeStatus === "free"
                  ? "Offerte"
                  : formatXof(order.deliveryFee)}
            </dd>
          </div>
          <div className="flex justify-between border-t border-line pt-3 text-base font-semibold">
            <dt>{order.deliveryFeeStatus === "to_confirm" ? "Total hors livraison" : "Total"}</dt>
            <dd className="tabular" data-testid="order-total">
              {formatXof(order.total)}
            </dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="order-history" className="flex flex-col gap-4">
        <h2 id="order-history" className="font-display text-xl font-semibold">
          Historique
        </h2>
        <ol className="flex flex-col gap-3 text-sm">
          {order.events.map((event, index) => (
            <li key={index} className="flex gap-3">
              <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
              <span>
                <span className="font-medium">{eventLabel(event.axis, event.value)}</span>
                <time className="block text-fg-muted" dateTime={event.at.toISOString()}>
                  {formatDateTime(event.at)}
                </time>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
