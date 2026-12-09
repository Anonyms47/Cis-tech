import type { ComponentProps } from "react";

import { cn } from "@/lib/utils/cn";

export type BadgeTone = "neutral" | "inverse" | "success" | "warning" | "danger" | "info" | "demo";

const tones: Record<BadgeTone, string> = {
  neutral: "bg-surface-muted text-fg border-line",
  inverse: "bg-surface-inverse text-fg-inverse border-transparent",
  success: "bg-success-bg text-success border-transparent",
  warning: "bg-warning-bg text-warning border-transparent",
  danger: "bg-danger-bg text-danger border-transparent",
  info: "bg-info-bg text-info border-transparent",
  demo: "bg-demo text-on-demo border-transparent",
};

export function Badge({
  tone = "neutral",
  className,
  ...props
}: ComponentProps<"span"> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-xs font-semibold tracking-wide uppercase",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
