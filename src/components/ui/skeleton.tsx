import type { ComponentProps } from "react";

import { cn } from "@/lib/utils/cn";

/** Espace réservé pendant le chargement : dimensions explicites pour éviter tout décalage (CLS). */
export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "animate-pulse rounded-md bg-surface-muted motion-reduce:animate-none",
        className,
      )}
      {...props}
    />
  );
}
