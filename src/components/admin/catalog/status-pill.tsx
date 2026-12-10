import { PRODUCT_STATUS_LABELS, type ProductStatus } from "@/features/catalog/admin-rules";
import { cn } from "@/lib/utils/cn";

const STATUS_TONE: Record<ProductStatus, string> = {
  active: "bg-success-bg text-success",
  draft: "bg-warning-bg text-warning",
  archived: "bg-surface text-fg-muted ring-1 ring-line ring-inset",
};

/** Statut de publication (texte toujours présent, la couleur n'est pas seule porteuse de sens). */
export function ProductStatusPill({ status }: { status: ProductStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        STATUS_TONE[status],
      )}
    >
      {PRODUCT_STATUS_LABELS[status]}
    </span>
  );
}
