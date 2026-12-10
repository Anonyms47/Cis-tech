"use client";

import { useEffect, useState } from "react";

import { quoteCartAction } from "@/features/checkout/actions";

import type { CartLineInput, CartQuote } from "./types";

type QuoteState = { key: string; quote: CartQuote | null; error: string | null };

/**
 * Chiffrage serveur d'une liste de lignes, relancé (avec un court délai) à chaque
 * modification. `pending` est vrai tant que le chiffrage affiché ne correspond pas
 * exactement aux lignes courantes : on ne permet jamais de commander sur un total périmé.
 */
export function useCartQuote(lines: readonly CartLineInput[], enabled = true) {
  const key = JSON.stringify(lines);
  const [state, setState] = useState<QuoteState>({ key: "", quote: null, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void quoteCartAction(JSON.parse(key)).then(
        (result) => {
          if (cancelled) return;
          setState(
            result.ok
              ? { key, quote: result.quote, error: null }
              : { key, quote: null, error: result.message },
          );
        },
        () => {
          if (!cancelled) setState({ key, quote: null, error: "Connexion impossible. Réessaie." });
        },
      );
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [key, enabled, attempt]);

  const current = state.key === key;
  return {
    quote: current ? state.quote : null,
    /** Dernier chiffrage connu, même périmé : évite les sauts de mise en page. */
    lastQuote: state.quote,
    error: current ? state.error : null,
    pending: enabled && !current,
    retry: () => setAttempt((n) => n + 1),
  };
}
