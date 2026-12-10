"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveVariantAction, setVariantCostAction } from "@/features/catalog/admin-actions";

import { FormMessage, SelectField } from "./fields";

interface VariantValues {
  id: string;
  sku: string;
  name: string;
  price: number;
  compareAt: number | null;
  status: "active" | "archived";
}

const plain = (amount: number | null) => (amount === null ? "" : String(amount));

/**
 * Ajout ou modification d'une variante. Le SKU est choisi à la création puis figé : il est
 * cité par les commandes, le stock et les documents. Un prix barré n'est accepté que s'il
 * est supérieur au prix (aucune fausse promotion).
 */
export function VariantEditor({
  productId,
  slug,
  version,
  productName,
  variant,
}: {
  productId: string;
  slug: string;
  version: number;
  productName: string;
  variant: VariantValues | null;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState({
    name: "",
    price: "",
    compareAt: "",
    sku: "",
    status: "active",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const id = useId();

  function open() {
    setValues({
      name: variant?.name ?? "",
      price: plain(variant?.price ?? null),
      compareAt: plain(variant?.compareAt ?? null),
      sku: "",
      status: variant?.status ?? "active",
    });
    setErrors({});
    setMessage(null);
    dialogRef.current?.showModal();
  }

  function submit() {
    setErrors({});
    setMessage(null);
    startTransition(async () => {
      const result = await saveVariantAction({
        productId,
        slug,
        version,
        variantId: variant?.id ?? null,
        ...values,
      });
      if (result.ok) {
        dialogRef.current?.close();
        router.refresh();
        return;
      }
      setErrors(result.fieldErrors ?? {});
      setMessage(result.message);
      if (result.conflict) router.refresh();
    });
  }

  const set = (key: keyof typeof values) => (value: string) =>
    setValues((current) => ({ ...current, [key]: value }));
  const title = variant ? `Modifier ${variant.name}` : "Ajouter une variante";

  return (
    <>
      {variant ? (
        <Button variant="secondary" size="sm" className="min-h-11 sm:min-h-9" onClick={open}>
          Modifier
          <span className="sr-only">
            {" "}
            la variante {variant.name} ({variant.sku})
          </span>
        </Button>
      ) : (
        <Button variant="secondary" onClick={open}>
          Ajouter une variante
        </Button>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby={`${id}-title`}
        className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl bg-surface p-0 text-left text-fg shadow-lg backdrop:bg-black/50"
      >
        <form
          noValidate
          className="flex flex-col gap-4 p-6"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div>
            <h2 id={`${id}-title`} className="font-display text-xl font-medium">
              {title}
            </h2>
            <p className="mt-1 text-sm text-fg-muted">
              {productName}
              {variant ? ` · SKU ${variant.sku}` : ""}
            </p>
          </div>
          <Input
            label="Nom de la variante"
            hint="Ex. : Noir, iPhone 15. Vide : « Standard »."
            maxLength={120}
            value={values.name}
            onChange={(event) => set("name")(event.target.value)}
            error={errors.name}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Prix (F CFA)"
              required
              inputMode="numeric"
              value={values.price}
              onChange={(event) => set("price")(event.target.value)}
              error={errors.price}
            />
            <Input
              label="Prix barré (F CFA)"
              hint="Seulement un ancien prix réel."
              inputMode="numeric"
              value={values.compareAt}
              onChange={(event) => set("compareAt")(event.target.value)}
              error={errors.compareAt}
            />
          </div>
          {variant ? null : (
            <Input
              label="SKU"
              hint="Vide : généré. Ne pourra plus être modifié."
              maxLength={64}
              value={values.sku}
              onChange={(event) => set("sku")(event.target.value)}
              error={errors.sku}
              autoCapitalize="characters"
              autoComplete="off"
            />
          )}
          <SelectField
            label="Statut"
            value={values.status}
            onChange={(event) => set("status")(event.target.value)}
            error={errors.status}
          >
            <option value="active">Active (en vente si le produit est publié)</option>
            <option value="archived">Archivée (masquée)</option>
          </SelectField>

          <FormMessage message={message} />

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => dialogRef.current?.close()}>
              Annuler
            </Button>
            <Button type="submit" loading={pending}>
              {variant ? "Enregistrer" : "Ajouter"}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}

/** Coût d'achat (direction). Vide = inconnu : la marge n'est alors pas calculée. */
export function CostEditor({
  productId,
  variantId,
  label,
  cost,
}: {
  productId: string;
  variantId: string;
  label: string;
  cost: number | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState(plain(cost));
  const [error, setError] = useState<string | undefined>(undefined);
  const id = useId();

  return (
    <form
      noValidate
      className="flex items-start gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        setError(undefined);
        startTransition(async () => {
          const result = await setVariantCostAction({ productId, variantId, cost: value });
          if (result.ok) {
            router.refresh();
            return;
          }
          setError(result.fieldErrors?.cost ?? result.message);
        });
      }}
    >
      <div className="w-28">
        <Input
          id={id}
          label={`Coût d'achat de ${label} (F CFA)`}
          hideLabel
          inputMode="numeric"
          placeholder="Inconnu"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          error={error}
          className="h-11 sm:h-9"
        />
      </div>
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        className="min-h-11 sm:min-h-9"
        loading={pending}
      >
        OK<span className="sr-only"> : enregistrer le coût de {label}</span>
      </Button>
    </form>
  );
}
