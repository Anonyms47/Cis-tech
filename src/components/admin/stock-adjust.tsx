"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { adjustStockAction } from "@/features/inventory/actions";
import { STOCK_REASONS, type StockReason } from "@/features/inventory/stock-rules";

interface Props {
  variantId: string;
  label: string;
  available: number;
  reserved: number;
}

function newKey(): string {
  return crypto.randomUUID();
}

/**
 * Ajustement manuel d'un article. Une clé d'idempotence est générée à l'ouverture : un
 * double clic ou une nouvelle tentative après coupure réseau n'applique le mouvement qu'une fois.
 */
export function StockAdjustButton({ variantId, label, available, reserved }: Props) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState<StockReason>("purchase_receipt");
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [quantity, setQuantity] = useState("1");
  const [note, setNote] = useState("");
  const [key, setKey] = useState(newKey);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const id = useId();

  const reasonDef = STOCK_REASONS.find((r) => r.key === reason);
  const fixedDirection = reasonDef && reasonDef.direction !== "both" ? reasonDef.direction : null;
  const effectiveDirection = fixedDirection ?? direction;

  // Clé liée au CONTENU : renvoyer le même formulaire réutilise la clé (pas de double effet),
  // le modifier en crée une nouvelle (sinon la seconde saisie serait silencieusement ignorée).
  const touch = () => setKey(newKey());

  function open() {
    setReason("purchase_receipt");
    setDirection("in");
    setQuantity("1");
    setNote("");
    setErrors({});
    setMessage(null);
    setKey(newKey());
    dialogRef.current?.showModal();
  }

  function submit() {
    setErrors({});
    setMessage(null);
    startTransition(async () => {
      const result = await adjustStockAction({
        variantId,
        direction: effectiveDirection,
        quantity,
        reason,
        note,
        idempotencyKey: key,
      });
      if (result.ok) {
        dialogRef.current?.close();
        setDone(`${label} : disponible ${result.available}.`);
        router.refresh();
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
      <p id={`${id}-${name}-error`} role="alert" className="text-sm font-medium text-danger">
        {errors[name]}
      </p>
    ) : null;

  return (
    <>
      <Button variant="secondary" size="sm" className="min-h-11 sm:min-h-9" onClick={open}>
        Ajuster<span className="sr-only"> le stock de {label}</span>
      </Button>
      <span role="status" aria-live="polite" className="sr-only">
        {done}
      </span>

      <dialog
        ref={dialogRef}
        aria-labelledby={`${id}-title`}
        className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl bg-surface p-0 text-left text-fg shadow-lg backdrop:bg-black/50"
      >
        <form
          className="flex flex-col gap-4 p-6"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div>
            <h2 id={`${id}-title`} className="font-display text-xl font-medium">
              Ajuster le stock
            </h2>
            <p className="mt-1 text-sm text-fg-muted">
              {label} · disponible {available}
              {reserved > 0
                ? `, dont ${reserved} réservé${reserved > 1 ? "s" : ""} non sortable${reserved > 1 ? "s" : ""}`
                : ""}
            </p>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Motif</legend>
            {STOCK_REASONS.map((item) => (
              <label key={item.key} className="flex min-h-11 items-center gap-3 rounded-md px-1">
                <input
                  type="radio"
                  name="reason"
                  value={item.key}
                  checked={reason === item.key}
                  onChange={() => {
                    setReason(item.key);
                    touch();
                  }}
                  className="size-5 accent-[var(--color-interactive)]"
                />
                {item.label}
              </label>
            ))}
          </fieldset>

          {fixedDirection === null ? (
            <fieldset className="flex gap-2">
              <legend className="mb-1 text-sm font-medium">Sens</legend>
              {(["in", "out"] as const).map((value) => (
                <label
                  key={value}
                  className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md border border-line-strong has-[:checked]:border-fg has-[:checked]:bg-surface-muted"
                >
                  <input
                    type="radio"
                    name="direction"
                    value={value}
                    checked={direction === value}
                    onChange={() => {
                      setDirection(value);
                      touch();
                    }}
                    className="sr-only"
                  />
                  {value === "in" ? "Ajouter" : "Retirer"}
                </label>
              ))}
            </fieldset>
          ) : (
            <p className="text-sm text-fg-muted">
              {fixedDirection === "in" ? "Entrée en stock." : "Sortie de stock."}
            </p>
          )}
          {fieldError("direction")}

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-qty`} className="text-sm font-medium">
              Quantité
            </label>
            <input
              id={`${id}-qty`}
              type="number"
              inputMode="numeric"
              min={1}
              max={10000}
              step={1}
              value={quantity}
              onChange={(event) => {
                setQuantity(event.target.value);
                touch();
              }}
              className="h-11 w-32 rounded-md border border-line-strong bg-surface px-3 text-base text-fg tabular-nums"
              {...field("quantity")}
            />
            {fieldError("quantity")}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-note`} className="text-sm font-medium">
              Justification (obligatoire)
            </label>
            <textarea
              id={`${id}-note`}
              rows={2}
              maxLength={500}
              value={note}
              placeholder="Ex. : réception du bon fournisseur n° …"
              onChange={(event) => {
                setNote(event.target.value);
                touch();
              }}
              className="rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-fg placeholder:text-fg-subtle"
              {...field("note")}
            />
            {fieldError("note")}
          </div>

          {message ? (
            <p
              role="alert"
              className="rounded-md bg-danger-bg px-3 py-2 text-sm font-medium text-danger"
            >
              {message}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => dialogRef.current?.close()}>
              Annuler
            </Button>
            <Button type="submit" loading={pending}>
              {effectiveDirection === "in" ? "Ajouter au stock" : "Retirer du stock"}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
