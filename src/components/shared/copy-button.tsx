"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { buttonStyles, type ButtonSize, type ButtonVariant } from "@/components/ui/button";

/** Copie dans le presse-papiers, avec confirmation annoncée et repli si l'API est refusée. */
export function CopyButton({
  value,
  label,
  copiedLabel = "Copié",
  variant = "secondary",
  size = "md",
  className,
  testId,
}: {
  value: string;
  label: string;
  copiedLabel?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  testId?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("error");
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), 2500);
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={buttonStyles({ variant, size, className })}
      data-testid={testId}
    >
      {state === "copied" ? (
        <Check aria-hidden="true" className="size-4" />
      ) : (
        <Copy aria-hidden="true" className="size-4" />
      )}
      <span aria-live="polite">
        {state === "copied"
          ? copiedLabel
          : state === "error"
            ? "Copie impossible : sélectionne le texte"
            : label}
      </span>
    </button>
  );
}
