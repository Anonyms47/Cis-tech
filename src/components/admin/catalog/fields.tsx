import { useId, type ComponentProps } from "react";

import { cn } from "@/lib/utils/cn";

/** Champs de la console non couverts par `Input` : zone de texte et liste, mêmes règles d'accessibilité. */

const control =
  "w-full rounded-md border bg-surface px-3 text-base text-fg placeholder:text-fg-subtle transition-colors duration-150 focus-visible:border-fg";

function Described({
  id,
  hint,
  error,
}: {
  id: string;
  hint?: string | undefined;
  error?: string | undefined;
}) {
  return (
    <>
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-fg-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </>
  );
}

function describedBy(id: string, hint?: string, error?: string) {
  return (
    [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") ||
    undefined
  );
}

export function TextArea({
  label,
  hint,
  error,
  className,
  ...props
}: Omit<ComponentProps<"textarea">, "id"> & {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-fg">
        {label}
      </label>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        className={cn(control, "py-2", error ? "border-danger" : "border-line-strong", className)}
        {...props}
      />
      <Described id={id} hint={hint} error={error} />
    </div>
  );
}

export function SelectField({
  label,
  hint,
  error,
  className,
  children,
  ...props
}: Omit<ComponentProps<"select">, "id"> & {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-fg">
        {label}
      </label>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        className={cn(control, "h-11", error ? "border-danger" : "border-line-strong", className)}
        {...props}
      >
        {children}
      </select>
      <Described id={id} hint={hint} error={error} />
    </div>
  );
}

export function FormMessage({
  message,
  tone = "danger",
}: {
  message: string | null;
  tone?: "danger" | "success";
}) {
  if (!message) return null;
  return (
    <p
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "rounded-md px-3 py-2 text-sm font-medium",
        tone === "danger" ? "bg-danger-bg text-danger" : "bg-success-bg text-success",
      )}
    >
      {message}
    </p>
  );
}
