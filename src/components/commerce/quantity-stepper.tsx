"use client";

import { Minus, Plus } from "lucide-react";

import { cn } from "@/lib/utils/cn";

/** Sélecteur de quantité accessible : boutons ±, valeur annoncée, bornes respectées. */
export function QuantityStepper({
  value,
  max,
  onChange,
  label,
  labelledBy,
  disabled = false,
  className,
}: {
  value: number;
  max: number;
  onChange: (next: number) => void;
  label?: string;
  labelledBy?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      className={cn(
        "inline-flex h-11 items-center rounded-md border border-line-strong",
        className,
      )}
    >
      <button
        type="button"
        className="grid size-11 place-items-center text-fg disabled:text-fg-subtle"
        onClick={() => onChange(value - 1)}
        disabled={disabled || value <= 1}
        aria-label="Diminuer la quantité"
      >
        <Minus aria-hidden="true" className="size-4" />
      </button>
      <output aria-live="polite" className="tabular w-8 text-center text-sm font-semibold">
        {value}
      </output>
      <button
        type="button"
        className="grid size-11 place-items-center text-fg disabled:text-fg-subtle"
        onClick={() => onChange(value + 1)}
        disabled={disabled || value >= max}
        aria-label="Augmenter la quantité"
      >
        <Plus aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
