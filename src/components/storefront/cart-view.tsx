"use client";

import { ArrowRight, RotateCcw, ShoppingBag, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { AvailabilityLabel } from "@/components/commerce/availability";
import { ProductImageFallback } from "@/components/commerce/product-image-fallback";
import { ProductPhoto } from "@/components/commerce/product-photo";
import { QuantityStepper } from "@/components/commerce/quantity-stepper";
import { buttonStyles } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  MAX_LINE_QUANTITY,
  removeLine,
  replaceCart,
  setLineQuantity,
  useCart,
  useCartHydrated,
} from "@/features/cart/store";
import type { QuotedLine } from "@/features/cart/types";
import { useCartQuote } from "@/features/cart/use-quote";
import { formatXof } from "@/lib/commerce/money";
import { cn } from "@/lib/utils/cn";

type Undo = { label: string; restore: () => void };

/**
 * Panier : les lignes viennent du stockage local (identifiants), les prix et la
 * disponibilité du serveur. Une variante retirée du catalogue est enlevée et annoncée.
 */
export function CartView() {
  const lines = useCart();
  const hydrated = useCartHydrated();
  const { quote, lastQuote, error, pending, retry } = useCartQuote(lines, hydrated);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [removedNotice, setRemovedNotice] = useState<number>(0);
  const undoTimer = useRef<number | undefined>(undefined);

  // Variantes disparues du catalogue : retirées du panier local, avec un message.
  useEffect(() => {
    if (!quote || quote.missing.length === 0) return;
    const missing = new Set(quote.missing);
    replaceCart(lines.filter((line) => !missing.has(line.variantId)));
    window.setTimeout(() => setRemovedNotice(missing.size), 0);
  }, [quote, lines]);

  useEffect(() => () => window.clearTimeout(undoTimer.current), []);

  function onRemove(line: QuotedLine) {
    const restore = removeLine(line.variantId);
    setUndo({ label: line.productName, restore });
    window.clearTimeout(undoTimer.current);
    undoTimer.current = window.setTimeout(() => setUndo(null), 8000);
  }

  const shown = quote ?? lastQuote;
  const shownLines = (shown?.lines ?? []).filter((l) =>
    lines.some((c) => c.variantId === l.variantId),
  );
  const blocked = shownLines.some((l) => l.issue !== null);

  if (hydrated && lines.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <Status undo={undo} onUndo={() => setUndo(null)} removed={removedNotice} />
        <EmptyCart />
      </div>
    );
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-14">
      <section aria-labelledby="cart-lines" className="flex flex-col gap-4">
        <h2 id="cart-lines" className="sr-only">
          Articles
        </h2>
        <Status undo={undo} onUndo={() => setUndo(null)} removed={removedNotice} />
        {error ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-4 border border-danger p-4 text-sm"
          >
            <span>{error}</span>
            <button
              type="button"
              className={buttonStyles({ variant: "secondary", size: "sm" })}
              onClick={retry}
            >
              Réessayer
            </button>
          </div>
        ) : null}
        {!hydrated || (!shown && pending) ? (
          <ul className="flex flex-col divide-y divide-line border-y border-line" aria-busy="true">
            {Array.from({ length: Math.max(1, Math.min(lines.length, 3)) }, (_, i) => (
              <li key={i} className="flex gap-4 py-5">
                <Skeleton className="size-24 shrink-0" />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-4 w-1/3" />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <ul
            className="flex flex-col divide-y divide-line border-y border-line"
            data-testid="cart-lines"
          >
            {shownLines.map((line) => {
              const quantity =
                lines.find((l) => l.variantId === line.variantId)?.quantity ?? line.quantity;
              return (
                <li
                  key={line.variantId}
                  className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-4 py-5 sm:grid-cols-[7rem_minmax(0,1fr)_auto]"
                >
                  <Link
                    href={`/produits/${line.productSlug}`}
                    className="chamfer-sm relative aspect-square overflow-hidden bg-white"
                    tabIndex={-1}
                    aria-hidden="true"
                  >
                    {line.image ? (
                      <ProductPhoto image={line.image} sizes="112px" padding="p-2" />
                    ) : (
                      <ProductImageFallback name={line.productName} />
                    )}
                  </Link>
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <Link
                      href={`/produits/${line.productSlug}`}
                      className="font-display text-base leading-snug font-medium text-fg hover:underline"
                    >
                      {line.productName}
                    </Link>
                    {line.variantName ? (
                      <p className="text-sm text-fg-muted">{line.variantName}</p>
                    ) : null}
                    <p className="tabular text-sm text-fg-muted">
                      {formatXof(line.unitPrice)} l&apos;unité
                    </p>
                    <AvailabilityLabel availability={line.availability} />
                    {line.issue === "out_of_stock" ? (
                      <p className="text-sm font-medium text-danger">
                        Plus disponible : retire cet article pour continuer.
                      </p>
                    ) : null}
                  </div>
                  <div className="col-span-2 flex items-center justify-between gap-3 sm:col-span-1 sm:flex-col sm:items-end">
                    <QuantityStepper
                      value={quantity}
                      max={MAX_LINE_QUANTITY}
                      onChange={(next) => setLineQuantity(line.variantId, next)}
                      label={`Quantité pour ${line.productName}`}
                    />
                    <p
                      className={cn("tabular text-base font-semibold", pending && "text-fg-muted")}
                    >
                      {formatXof(line.lineTotal)}
                    </p>
                    <button
                      type="button"
                      onClick={() => onRemove(line)}
                      className="inline-flex min-h-11 items-center gap-1.5 text-sm text-fg-muted hover:text-fg"
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                      Retirer<span className="sr-only"> {line.productName}</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <Link
          href="/boutique"
          className="self-start text-sm font-medium text-fg underline-offset-4 hover:underline"
        >
          Continuer mes achats
        </Link>
      </section>

      <aside aria-labelledby="cart-summary" className="lg:sticky lg:top-24 lg:self-start">
        <div className="chamfer flex flex-col gap-5 bg-surface-muted p-6">
          <h2 id="cart-summary" className="font-display text-lg font-semibold">
            Récapitulatif
          </h2>
          <dl className="flex flex-col gap-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-fg-muted">
                Sous-total
                {shown ? ` (${shown.itemCount} article${shown.itemCount > 1 ? "s" : ""})` : ""}
              </dt>
              <dd className="tabular font-semibold" aria-live="polite" data-testid="cart-subtotal">
                {shown ? formatXof(shown.subtotal) : "—"}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-fg-muted">Livraison</dt>
              <dd className="text-right">Selon ta zone, à l&apos;étape suivante</dd>
            </div>
          </dl>
          <p className="text-xs leading-relaxed text-fg-muted">
            Prix relus sur le catalogue à chaque modification, puis vérifiés une dernière fois à la
            confirmation.
          </p>
          {blocked || pending || !quote?.orderable ? (
            <button type="button" disabled className={buttonStyles({ size: "lg" })}>
              {pending ? "Mise à jour…" : "Passer la commande"}
            </button>
          ) : (
            <Link
              href="/commande"
              className={buttonStyles({ size: "lg" })}
              data-testid="go-checkout"
            >
              Passer la commande
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          )}
          <p className="text-xs text-fg-muted">
            Sans compte · paiement à la livraison (simulé dans cette démonstration)
          </p>
        </div>
      </aside>
    </div>
  );
}

function Status({
  undo,
  onUndo,
  removed,
}: {
  undo: Undo | null;
  onUndo: () => void;
  removed: number;
}) {
  return (
    <div aria-live="polite" className="empty:hidden">
      {undo ? (
        <div className="flex items-center justify-between gap-4 bg-surface-muted p-3 text-sm">
          <span>
            <strong className="font-semibold">{undo.label}</strong> retiré du panier.
          </span>
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-1.5 font-semibold underline-offset-4 hover:underline"
            onClick={() => {
              undo.restore();
              onUndo();
            }}
          >
            <RotateCcw aria-hidden="true" className="size-4" />
            Annuler
          </button>
        </div>
      ) : null}
      {removed > 0 ? (
        <p className="mt-2 text-sm text-fg-muted">
          {removed > 1
            ? `${removed} articles ne sont plus au catalogue et ont été retirés.`
            : "Un article n'est plus au catalogue et a été retiré."}
        </p>
      ) : null}
    </div>
  );
}

function EmptyCart() {
  return (
    <div className="chamfer flex flex-col items-start gap-5 bg-surface-muted p-8 sm:p-12">
      <ShoppingBag aria-hidden="true" className="size-8 text-fg-muted" />
      <div className="flex flex-col gap-2">
        <h2 className="font-display text-2xl font-semibold">Ton panier est vide</h2>
        <p className="max-w-prose text-fg-muted">
          Parcours le catalogue ou laisse le Finder te guider selon ton téléphone et ton budget.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href="/boutique" className={buttonStyles({})}>
          Voir la boutique
        </Link>
        <Link href="/finder" className={buttonStyles({ variant: "secondary" })}>
          Trouver le bon accessoire
        </Link>
      </div>
    </div>
  );
}
