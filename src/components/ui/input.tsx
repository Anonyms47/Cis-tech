import { useId, type ComponentProps } from "react";

import { cn } from "@/lib/utils/cn";

type InputProps = Omit<ComponentProps<"input">, "id"> & {
  label: string;
  hint?: string;
  error?: string | undefined;
  /** Masque visuellement le libellé tout en le conservant pour les lecteurs d'écran. */
  hideLabel?: boolean;
  id?: string;
};

/**
 * Champ de saisie accessible : libellé associé, aide et erreur reliées par
 * aria-describedby, état aria-invalid, message d'erreur annoncé (role="alert").
 */
export function Input({
  label,
  hint,
  error,
  hideLabel = false,
  id,
  className,
  required,
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={inputId}
        className={cn("text-sm font-medium text-fg", hideLabel && "sr-only")}
      >
        {label}
        {required ? (
          <span aria-hidden="true" className="ml-0.5 text-danger">
            *
          </span>
        ) : null}
      </label>
      <input
        id={inputId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          "h-11 w-full rounded-md border bg-surface px-3 text-base text-fg placeholder:text-fg-subtle",
          "transition-colors duration-150 focus-visible:border-fg",
          "disabled:cursor-not-allowed disabled:bg-disabled disabled:text-disabled-fg",
          error ? "border-danger" : "border-line-strong",
          className,
        )}
        {...props}
      />
      {hint ? (
        <p id={hintId} className="text-sm text-fg-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
