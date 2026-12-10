import { ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";

import { STAFF_STATUS_LABELS, type Axis } from "@/features/orders/workflow";
import { cn } from "@/lib/utils/cn";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 px-4 pt-6 pb-5 sm:px-8 lg:pt-10">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-medium text-fg sm:text-3xl">{title}</h1>
        {description ? <p className="mt-1.5 max-w-2xl text-fg-muted">{description}</p> : null}
      </div>
      {actions}
    </header>
  );
}

const TONE: Record<string, "neutral" | "info" | "success" | "warning" | "danger"> = {
  "commercial:request": "warning",
  "commercial:confirmed": "info",
  "commercial:cancelled": "neutral",
  "commercial:closed": "success",
  "commercial:dispute": "danger",
  "fulfillment:preparing": "info",
  "fulfillment:ready": "info",
  "fulfillment:shipped": "info",
  "fulfillment:delivered": "success",
  "fulfillment:failed": "danger",
  "fulfillment:returning": "warning",
  "fulfillment:returned": "neutral",
  "payment:paid": "success",
  "payment:pending": "warning",
  "payment:partial": "warning",
  "payment:failed": "danger",
  "payment:refunding": "warning",
  "payment:refunded": "neutral",
  "payment:partially_refunded": "neutral",
};

const TONE_CLASS = {
  neutral: "bg-surface text-fg-muted ring-1 ring-line ring-inset",
  info: "bg-info-bg text-info",
  success: "bg-success-bg text-success",
  warning: "bg-warning-bg text-warning",
  danger: "bg-danger-bg text-danger",
} as const;

/** Pastille d'état (texte toujours présent : la couleur n'est jamais seule porteuse de sens). */
export function StatusPill({ axis, value }: { axis: Axis; value: string }) {
  const tone = TONE[`${axis}:${value}`] ?? "neutral";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        TONE_CLASS[tone],
      )}
    >
      {STAFF_STATUS_LABELS[axis][value] ?? value}
    </span>
  );
}

export function ForbiddenNotice({ what }: { what: string }) {
  return (
    <div className="mx-4 mt-8 flex max-w-xl gap-4 rounded-xl bg-surface p-6 sm:mx-8" role="status">
      <ShieldAlert aria-hidden="true" className="size-6 shrink-0 text-fg-muted" />
      <div>
        <h1 className="font-display text-xl font-medium text-fg">Accès non autorisé</h1>
        <p className="mt-1 text-fg-muted">
          Votre rôle ne permet pas de consulter {what}. Demandez l&apos;accès à la direction si vous
          en avez besoin.
        </p>
      </div>
    </div>
  );
}

export function Panel({
  title,
  action,
  children,
  className,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-xl bg-surface p-4 shadow-xs sm:p-6", className)}>
      {title ? (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-medium text-fg">{title}</h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}
