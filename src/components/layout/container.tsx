import type { ComponentProps } from "react";

import { cn } from "@/lib/utils/cn";

/** Largeur maximale + gouttières fluides + marges de sécurité (encoches). */
export function Container({
  className,
  size = "wide",
  ...props
}: ComponentProps<"div"> & { size?: "wide" | "prose" }) {
  return (
    <div
      className={cn(
        "mx-auto w-full px-[max(var(--gutter),var(--safe-left))]",
        size === "wide" ? "max-w-[var(--container-max)]" : "max-w-[var(--container-prose)]",
        className,
      )}
      {...props}
    />
  );
}
