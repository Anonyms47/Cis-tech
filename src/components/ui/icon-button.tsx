import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

type IconButtonProps = Omit<ComponentProps<"button">, "children" | "aria-label"> & {
  /** Libellé accessible OBLIGATOIRE : un bouton icône n'a pas de texte visible. */
  label: string;
  icon: ReactNode;
  variant?: "ghost" | "solid";
};

export function IconButton({
  label,
  icon,
  variant = "ghost",
  className,
  type = "button",
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "tap-target inline-flex items-center justify-center rounded-md transition-colors duration-150",
        "disabled:pointer-events-none disabled:text-disabled-fg",
        variant === "ghost"
          ? "text-fg hover:bg-surface-muted"
          : "bg-interactive text-on-interactive hover:bg-interactive-hover",
        className,
      )}
      {...props}
    >
      <span aria-hidden="true" className="inline-flex [&>svg]:size-5">
        {icon}
      </span>
    </button>
  );
}
