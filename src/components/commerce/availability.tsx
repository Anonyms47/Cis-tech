import type { Availability } from "@/features/catalog/types";
import { cn } from "@/lib/utils/cn";

const LABELS: Record<Availability["state"], string> = {
  in_stock: "Disponible",
  low_stock: "Derniers exemplaires",
  out_of_stock: "Rupture",
  unknown: "Disponibilité à confirmer",
};

const TONES: Record<Availability["state"], string> = {
  in_stock: "text-success",
  low_stock: "text-warning",
  out_of_stock: "text-fg-subtle",
  unknown: "text-fg-subtle",
};

/**
 * État de disponibilité PUBLIC (jamais une quantité). Un état issu des données de
 * démonstration est explicitement qualifié de « simulé » : il ne doit jamais passer pour réel.
 */
export function AvailabilityLabel({
  availability,
  className,
}: {
  availability: Availability;
  className?: string;
}) {
  const { state, simulated } = availability;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", className)}>
      <span
        aria-hidden="true"
        className={cn(
          "size-1.5 rotate-45 bg-current",
          TONES[state],
          state === "unknown" && "bg-transparent ring-1 ring-current",
        )}
      />
      <span className={TONES[state]}>{LABELS[state]}</span>
      {simulated && state !== "unknown" ? (
        <span className="text-fg-subtle">· stock simulé</span>
      ) : null}
    </span>
  );
}

export function isPurchasable(availability: Availability): boolean {
  return availability.state !== "out_of_stock";
}
