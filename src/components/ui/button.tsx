import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

// Habillage « Signal » (angles coupés, balayage au survol) : voir `.btn` dans globals.css.
const base =
  "btn inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap select-none";

const variants: Record<ButtonVariant, string> = {
  primary: "btn-primary font-semibold",
  secondary: "btn-secondary",
  ghost: "btn-ghost",
  danger: "btn-danger font-semibold",
};

// Hauteur minimale de 44 px dès la taille « md » (cible tactile confortable).
const sizes: Record<ButtonSize, string> = {
  sm: "h-9 px-3.5 text-sm",
  md: "h-11 px-5 text-sm",
  lg: "h-13 px-7 text-base",
};

export function buttonStyles({
  variant = "primary",
  size = "md",
  className,
}: {
  variant?: ButtonVariant | undefined;
  size?: ButtonSize | undefined;
  className?: string | undefined;
} = {}) {
  return cn(base, variants[variant], sizes[size], className);
}

type ButtonProps = ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Affiche un état de chargement accessible et empêche les doubles soumissions. */
  loading?: boolean;
  leadingIcon?: ReactNode;
};

export function Button({
  variant,
  size,
  loading = false,
  leadingIcon,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonStyles({ variant, size, className })}
      disabled={disabled === true || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? (
        <span
          aria-hidden="true"
          className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
        />
      ) : (
        leadingIcon
      )}
      {children}
    </button>
  );
}

type ButtonLinkProps = ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: ButtonSize };

/** Lien stylé comme un bouton (navigation). Un lien navigue, un bouton agit. */
export function ButtonLink({ variant, size, className, ...props }: ButtonLinkProps) {
  return <Link className={buttonStyles({ variant, size, className })} {...props} />;
}
