"use client";

import { Minus, Plus, Search, Trash2 } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import { Button, buttonStyles } from "@/components/ui/button";
import { quickSaleAction, searchSellableAction } from "@/features/quick-sale/actions";
import {
  MAX_QUICK_SALE_LINES,
  paidIsForced,
  QUICK_SALE_CHANNELS,
  QUICK_SALE_HANDOVERS,
  QUICK_SALE_PAYMENTS,
  type QuickSaleChannel,
  type QuickSaleHandover,
  type QuickSalePayment,
} from "@/features/quick-sale/rules";
import type { SellableVariant } from "@/features/quick-sale/server/quick-sale";
import { formatXof, lineTotal, subtotal, type Xof } from "@/lib/commerce/money";
import { cn } from "@/lib/utils/cn";

export interface QuickSaleZone {
  id: string;
  name: string;
  fee: Xof | null;
}

interface Line {
  item: SellableVariant;
  quantity: number;
}

const MAX_QTY = 20;
const fieldClass =
  "h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-base text-fg aria-[invalid=true]:border-danger";

function maxFor(item: SellableVariant): number {
  return item.available === null ? MAX_QTY : Math.max(0, Math.min(MAX_QTY, item.available));
}

/**
 * Vente rapide (AD-03). Le total affiché est indicatif : la base relit les prix et refuse
 * la vente si un prix a changé (`expected_subtotal_xof`). La clé d'idempotence suit le
 * contenu : un double clic n'enregistre qu'une vente, une modification en crée une nouvelle.
 */
export function QuickSaleForm({
  zones,
  canSeeStock,
}: {
  zones: QuickSaleZone[];
  canSeeStock: boolean;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SellableVariant[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [channel, setChannel] = useState<QuickSaleChannel>("physical");
  const [handover, setHandover] = useState<QuickSaleHandover>("immediate");
  const [payment, setPayment] = useState<QuickSalePayment>("cash");
  const [paidChoice, setPaidChoice] = useState(false);
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [district, setDistrict] = useState("");
  const [note, setNote] = useState("");
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState<{ orderNumber: string; isDemo: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const searchRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);

  const touch = () => setKey(crypto.randomUUID());
  const forcedPaid = paidIsForced(handover, payment);
  const paid = forcedPaid ?? paidChoice;
  const total = subtotal(lines.map((l) => ({ unitPrice: l.item.price, quantity: l.quantity })));
  const zone = zones.find((z) => z.id === zoneId) ?? null;
  const searchable = query.trim().length >= 2;
  const shown = searchable ? results : [];

  // Recherche différée : une requête par pause de frappe, la dernière réponse gagne.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      const result = await searchSellableAction(q);
      if (cancelled) return;
      setSearching(false);
      if (result.ok) {
        setResults(result.items);
        setSearchError(null);
      } else {
        setResults([]);
        setSearchError(result.message);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);

  function add(item: SellableVariant) {
    touch();
    setLines((current) => {
      const existing = current.find((l) => l.item.variantId === item.variantId);
      if (existing) {
        return current.map((l) =>
          l.item.variantId === item.variantId
            ? { ...l, quantity: Math.min(maxFor(item), l.quantity + 1) }
            : l,
        );
      }
      if (current.length >= MAX_QUICK_SALE_LINES) return current;
      return [...current, { item, quantity: 1 }];
    });
    setQuery("");
    setResults([]);
    searchRef.current?.focus();
  }

  function setQuantity(variantId: string, quantity: number) {
    touch();
    setLines((current) =>
      current.map((l) =>
        l.item.variantId === variantId
          ? { ...l, quantity: Math.max(1, Math.min(maxFor(l.item), quantity)) }
          : l,
      ),
    );
  }

  function remove(variantId: string) {
    touch();
    setLines((current) => current.filter((l) => l.item.variantId !== variantId));
  }

  function reset() {
    setLines([]);
    setContactName("");
    setContactPhone("");
    setZoneId("");
    setDistrict("");
    setNote("");
    setPaidChoice(false);
    setErrors({});
    setMessage(null);
    setDone(null);
    touch();
    window.setTimeout(() => searchRef.current?.focus(), 0);
  }

  function submit() {
    setErrors({});
    setMessage(null);
    startTransition(async () => {
      const result = await quickSaleAction({
        lines: lines.map((l) => ({ variantId: l.item.variantId, quantity: l.quantity })),
        expectedSubtotal: total,
        channel,
        payment,
        handover,
        paid,
        contactName,
        contactPhone,
        zoneId: handover === "delivery" && zoneId ? zoneId : null,
        district,
        note,
        idempotencyKey: key,
      });
      if (result.ok) {
        setDone({ orderNumber: result.orderNumber, isDemo: result.isDemo });
        return;
      }
      setErrors(result.fieldErrors ?? {});
      setMessage(result.message);
    });
  }

  const field = (name: string) => ({
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${id}-${name}-error` : undefined,
  });
  const fieldError = (name: string) =>
    errors[name] ? (
      <p id={`${id}-${name}-error`} className="text-sm font-medium text-danger">
        {errors[name]}
      </p>
    ) : null;

  if (done) {
    return (
      <section
        aria-labelledby={`${id}-done`}
        className="mx-4 flex max-w-xl flex-col gap-4 rounded-xl border border-line bg-surface p-6 sm:mx-8"
      >
        <h2
          id={`${id}-done`}
          ref={doneRef}
          tabIndex={-1}
          className="font-display text-xl font-medium outline-none"
        >
          Vente {done.orderNumber} enregistrée
        </h2>
        <p className="text-sm text-fg-muted">
          {handover === "immediate"
            ? "Articles remis, paiement constaté, commande clôturée. Le stock a été décrémenté."
            : "Commande confirmée et stock réservé. Elle apparaît dans la file « À préparer »."}
          {done.isDemo ? " Vente fictive de démonstration [DÉMO]." : ""}
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href={`/admin/commandes/${done.orderNumber}` as Route} className={buttonStyles()}>
            Voir la commande
          </Link>
          <Button variant="secondary" onClick={reset}>
            Nouvelle vente
          </Button>
        </div>
      </section>
    );
  }

  return (
    <form
      noValidate
      className="grid grid-cols-1 gap-6 px-4 pb-8 sm:px-8 lg:grid-cols-[minmax(0,1fr)_22rem]"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="flex min-w-0 flex-col gap-6">
        <section aria-labelledby={`${id}-items`} className="flex flex-col gap-3">
          <h2 id={`${id}-items`} className="text-sm font-semibold">
            Articles
          </h2>
          <div className="relative">
            <label htmlFor={`${id}-search`} className="sr-only">
              Rechercher un article par nom ou référence
            </label>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted"
            />
            <input
              ref={searchRef}
              id={`${id}-search`}
              type="search"
              autoComplete="off"
              placeholder="Nom ou référence (SKU)"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className={cn(fieldClass, "pl-9")}
              {...field("lines")}
            />
          </div>
          <p role="status" aria-live="polite" className="sr-only">
            {searching
              ? "Recherche…"
              : searchable
                ? `${results.length} article${results.length > 1 ? "s" : ""} trouvé${results.length > 1 ? "s" : ""}`
                : ""}
          </p>
          {searchable && searchError ? (
            <p className="text-sm font-medium text-danger">{searchError}</p>
          ) : null}
          {shown.length > 0 ? (
            <ul
              aria-label="Résultats"
              className="divide-y divide-line rounded-md border border-line"
            >
              {shown.map((item) => {
                const out = item.available !== null && item.available <= 0;
                return (
                  <li key={item.variantId} className="flex items-center gap-3 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {item.productName}
                        {item.variantName !== "Standard" ? ` · ${item.variantName}` : ""}
                      </p>
                      <p className="text-xs text-fg-muted tabular-nums">
                        {item.sku} · {formatXof(item.price)} ·{" "}
                        {item.available === null
                          ? canSeeStock
                            ? "stock non suivi"
                            : "stock non visible"
                          : `disponible ${item.available}`}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="min-h-11 sm:min-h-9"
                      disabled={out}
                      onClick={() => add(item)}
                    >
                      {out ? "Épuisé" : "Ajouter"}
                      <span className="sr-only"> {item.productName}</span>
                    </Button>
                  </li>
                );
              })}
            </ul>
          ) : searchable && !searching && !searchError ? (
            <p className="text-sm text-fg-muted">Aucun article en vente ne correspond.</p>
          ) : null}
          {fieldError("lines")}

          {lines.length === 0 ? (
            <p className="rounded-md border border-dashed border-line-strong px-4 py-6 text-center text-sm text-fg-muted">
              Aucun article. Recherchez un produit pour l&apos;ajouter.
            </p>
          ) : (
            <ul aria-label="Articles de la vente" className="flex flex-col gap-2">
              {lines.map(({ item, quantity }) => {
                const max = maxFor(item);
                const label = `${item.productName}${item.variantName !== "Standard" ? ` · ${item.variantName}` : ""}`;
                return (
                  <li
                    key={item.variantId}
                    className="flex flex-wrap items-center gap-3 rounded-md border border-line bg-surface px-3 py-2"
                  >
                    <div className="min-w-0 flex-1 basis-48">
                      <p className="text-sm font-medium">{label}</p>
                      <p className="text-xs text-fg-muted tabular-nums">
                        {item.sku} · {formatXof(item.price)} l&apos;unité
                      </p>
                    </div>
                    <div
                      className="flex items-center"
                      role="group"
                      aria-label={`Quantité de ${label}`}
                    >
                      <button
                        type="button"
                        className="grid size-11 place-items-center rounded-md text-fg-muted hover:bg-surface-muted disabled:opacity-40"
                        onClick={() => setQuantity(item.variantId, quantity - 1)}
                        disabled={quantity <= 1}
                        aria-label="Retirer un"
                      >
                        <Minus aria-hidden="true" className="size-4" />
                      </button>
                      <span
                        className="w-8 text-center text-sm font-semibold tabular-nums"
                        aria-live="polite"
                      >
                        {quantity}
                      </span>
                      <button
                        type="button"
                        className="grid size-11 place-items-center rounded-md text-fg-muted hover:bg-surface-muted disabled:opacity-40"
                        onClick={() => setQuantity(item.variantId, quantity + 1)}
                        disabled={quantity >= max}
                        aria-label="Ajouter un"
                      >
                        <Plus aria-hidden="true" className="size-4" />
                      </button>
                    </div>
                    <p className="ml-auto w-24 text-right text-sm font-semibold tabular-nums">
                      {formatXof(lineTotal(item.price, quantity))}
                    </p>
                    <button
                      type="button"
                      className="grid size-11 place-items-center rounded-md text-fg-muted hover:bg-surface-muted hover:text-danger"
                      onClick={() => remove(item.variantId)}
                      aria-label={`Retirer ${label}`}
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby={`${id}-client`} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <h2 id={`${id}-client`} className="text-sm font-semibold sm:col-span-2">
            Client
          </h2>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-name`} className="text-sm font-medium">
              Nom
            </label>
            <input
              id={`${id}-name`}
              autoComplete="off"
              value={contactName}
              onChange={(event) => {
                setContactName(event.target.value);
                touch();
              }}
              className={fieldClass}
              {...field("contactName")}
            />
            {fieldError("contactName")}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-phone`} className="text-sm font-medium">
              Téléphone
            </label>
            <input
              id={`${id}-phone`}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="77 000 00 00"
              value={contactPhone}
              onChange={(event) => {
                setContactPhone(event.target.value);
                touch();
              }}
              className={fieldClass}
              {...field("contactPhone")}
            />
            {fieldError("contactPhone")}
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor={`${id}-note`} className="text-sm font-medium">
              Note (facultatif)
            </label>
            <textarea
              id={`${id}-note`}
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                touch();
              }}
              className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-fg"
            />
          </div>
        </section>
      </div>

      <aside
        aria-labelledby={`${id}-summary`}
        className="flex min-w-0 flex-col gap-5 lg:sticky lg:top-4 lg:self-start"
      >
        <h2 id={`${id}-summary`} className="sr-only">
          Validation
        </h2>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-channel`} className="text-sm font-medium">
            Canal
          </label>
          <select
            id={`${id}-channel`}
            value={channel}
            onChange={(event) => {
              setChannel(event.target.value as QuickSaleChannel);
              touch();
            }}
            className={fieldClass}
          >
            {QUICK_SALE_CHANNELS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Remise</legend>
          {QUICK_SALE_HANDOVERS.map((h) => (
            <label
              key={h.value}
              className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-line-strong px-3 py-2.5 has-[:checked]:border-fg has-[:checked]:bg-surface-muted"
            >
              <input
                type="radio"
                name="handover"
                value={h.value}
                checked={handover === h.value}
                onChange={() => {
                  setHandover(h.value);
                  if (h.value === "immediate" && payment === "cash_on_delivery") setPayment("cash");
                  touch();
                }}
                className="mt-1 size-5 accent-[var(--color-interactive)]"
              />
              <span>
                <span className="block text-sm font-medium">{h.label}</span>
                <span className="block text-xs text-fg-muted">{h.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>

        {handover === "delivery" ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-zone`} className="text-sm font-medium">
                Zone de livraison
              </label>
              <select
                id={`${id}-zone`}
                value={zoneId}
                onChange={(event) => {
                  setZoneId(event.target.value);
                  touch();
                }}
                className={fieldClass}
                {...field("zoneId")}
              >
                <option value="">Choisir…</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
              {zone ? (
                <p className="text-xs text-fg-muted">
                  {zone.fee === null
                    ? "Frais à confirmer avec le client."
                    : `Frais : ${formatXof(zone.fee)}`}
                </p>
              ) : null}
              {fieldError("zoneId")}
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-district`} className="text-sm font-medium">
                Quartier, repère (facultatif)
              </label>
              <input
                id={`${id}-district`}
                autoComplete="off"
                value={district}
                maxLength={120}
                onChange={(event) => {
                  setDistrict(event.target.value);
                  touch();
                }}
                className={fieldClass}
              />
            </div>
          </div>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-payment`} className="text-sm font-medium">
            Paiement
          </label>
          <select
            id={`${id}-payment`}
            value={payment}
            onChange={(event) => {
              setPayment(event.target.value as QuickSalePayment);
              touch();
            }}
            className={fieldClass}
            {...field("payment")}
          >
            {QUICK_SALE_PAYMENTS.filter(
              (p) => handover === "delivery" || p.value !== "cash_on_delivery",
            ).map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          {fieldError("payment")}
        </div>

        <div className="flex flex-col gap-1">
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              checked={paid}
              disabled={forcedPaid !== null}
              onChange={(event) => {
                setPaidChoice(event.target.checked);
                touch();
              }}
              className="size-5 accent-[var(--color-interactive)]"
              aria-describedby={`${id}-paid-hint`}
            />
            <span className="text-sm font-medium">Paiement reçu</span>
          </label>
          <p id={`${id}-paid-hint`} className="text-xs text-fg-muted">
            {forcedPaid === true
              ? "Remise immédiate : le paiement est encaissé sur place."
              : forcedPaid === false
                ? "Paiement à la livraison : encaissement à confirmer lors de la livraison."
                : "Cochez seulement si l'argent est effectivement reçu (transfert visible, espèces)."}
          </p>
          {fieldError("paid")}
        </div>

        <div className="flex flex-col gap-3 border-t border-line pt-4">
          <p className="flex items-baseline justify-between">
            <span className="text-sm text-fg-muted">Articles</span>
            <span className="font-display text-2xl font-medium tabular-nums">
              {formatXof(total)}
            </span>
          </p>
          {handover === "delivery" ? (
            <p className="text-xs text-fg-muted">
              {zone === null
                ? "Frais de livraison selon la zone."
                : zone.fee === null
                  ? "Frais de livraison à confirmer, non inclus."
                  : `+ livraison ${formatXof(zone.fee)}`}
            </p>
          ) : null}
          {message ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {message}
            </p>
          ) : null}
          <Button type="submit" disabled={pending || lines.length === 0} className="w-full">
            {pending ? "Enregistrement…" : "Enregistrer la vente"}
          </Button>
          <p className="text-xs text-fg-muted">
            Prix et stock sont revérifiés à l&apos;enregistrement. Aucune remise commerciale : les
            règles de remise ne sont pas encore définies.
          </p>
        </div>
      </aside>
    </form>
  );
}
