import type { ComponentProps } from "react";

import { cn } from "@/lib/utils/cn";

type SectionProps = ComponentProps<"section"> & {
  /** Surface sombre : bascule les tokens sémantiques via [data-surface="dark"]. */
  surface?: "default" | "muted" | "dark";
};

export function Section({ surface = "default", className, ...props }: SectionProps) {
  return (
    <section
      data-surface={surface === "dark" ? "dark" : undefined}
      className={cn(
        "py-[var(--space-section)]",
        surface === "muted" && "bg-surface-muted",
        className,
      )}
      {...props}
    />
  );
}
