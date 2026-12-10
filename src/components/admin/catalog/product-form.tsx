"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createProductAction, updateProductAction } from "@/features/catalog/admin-actions";

import { FormMessage, SelectField, TextArea } from "./fields";

export interface CategoryChoice {
  id: string;
  name: string;
  universe: string | null;
}

interface Initial {
  name: string;
  categoryId: string | null;
  shortDescription: string | null;
  description: string | null;
  warrantyMonths: number | null;
}

type Props =
  | { mode: "create"; categories: CategoryChoice[] }
  | {
      mode: "edit";
      categories: CategoryChoice[];
      productId: string;
      slug: string;
      version: number;
      initial: Initial;
      readOnly: boolean;
    };

/** Regroupe les catégories par univers (optgroup) dans l'ordre reçu. */
function grouped(categories: CategoryChoice[]) {
  const groups = new Map<string, CategoryChoice[]>();
  for (const category of categories) {
    const key = category.universe ?? "Autres";
    groups.set(key, [...(groups.get(key) ?? []), category]);
  }
  return [...groups.entries()];
}

/**
 * Informations d'un produit (création ou modification). Les règles (nom, catégorie terminale,
 * longueurs, verrou de version) sont revérifiées par le serveur et la base.
 */
export function ProductForm(props: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const initial = props.mode === "edit" ? props.initial : null;
  const readOnly = props.mode === "edit" && props.readOnly;
  const [values, setValues] = useState({
    name: initial?.name ?? "",
    categoryId: initial?.categoryId ?? "",
    shortDescription: initial?.shortDescription ?? "",
    description: initial?.description ?? "",
    warrantyMonths:
      initial?.warrantyMonths === null || !initial ? "" : String(initial.warrantyMonths),
    variantName: "",
    price: "",
    sku: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const set = (key: keyof typeof values) => (value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
    setSaved(null);
  };

  function submit() {
    setErrors({});
    setMessage(null);
    setSaved(null);
    startTransition(async () => {
      const info = {
        name: values.name,
        categoryId: values.categoryId,
        shortDescription: values.shortDescription,
        description: values.description,
        warrantyMonths: values.warrantyMonths,
      };
      if (props.mode === "create") {
        const result = await createProductAction({
          ...info,
          variantName: values.variantName,
          price: values.price,
          sku: values.sku,
        });
        if (result.ok && result.id) {
          router.push(`/admin/catalogue/${result.id}?cree=1` as Route);
          return;
        }
        if (!result.ok) {
          setErrors(result.fieldErrors ?? {});
          setMessage(result.message);
        }
        return;
      }
      const result = await updateProductAction({
        ...info,
        productId: props.productId,
        slug: props.slug,
        version: props.version,
      });
      if (result.ok) {
        setSaved("Modifications enregistrées.");
        router.refresh();
        return;
      }
      setErrors(result.fieldErrors ?? {});
      setMessage(result.message);
      if (result.conflict) router.refresh();
    });
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <fieldset disabled={readOnly || pending} className="flex flex-col gap-5">
        <Input
          label="Nom du produit"
          required
          maxLength={200}
          value={values.name}
          onChange={(event) => set("name")(event.target.value)}
          error={errors.name}
          autoComplete="off"
        />
        <SelectField
          label="Catégorie"
          value={values.categoryId}
          onChange={(event) => set("categoryId")(event.target.value)}
          error={errors.categoryId}
          hint="Obligatoire pour publier."
        >
          <option value="">Aucune (brouillon)</option>
          {grouped(props.categories).map(([universe, items]) => (
            <optgroup key={universe} label={universe}>
              {items.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </optgroup>
          ))}
        </SelectField>

        {props.mode === "create" ? (
          <div className="grid gap-5 sm:grid-cols-3">
            <Input
              label="Prix (F CFA)"
              required
              inputMode="numeric"
              placeholder="12 500"
              value={values.price}
              onChange={(event) => set("price")(event.target.value)}
              error={errors.price}
            />
            <Input
              label="Variante"
              hint="Ex. : Noir. Vide : « Standard »."
              maxLength={120}
              value={values.variantName}
              onChange={(event) => set("variantName")(event.target.value)}
              error={errors.variantName}
            />
            <Input
              label="SKU"
              hint="Vide : généré (CT-000001)."
              maxLength={64}
              value={values.sku}
              onChange={(event) => set("sku")(event.target.value)}
              error={errors.sku}
              autoCapitalize="characters"
              autoComplete="off"
            />
          </div>
        ) : null}

        <TextArea
          label="Accroche"
          hint="Une ou deux phrases, 400 caractères au plus. Uniquement des faits vérifiés."
          rows={2}
          maxLength={400}
          value={values.shortDescription}
          onChange={(event) => set("shortDescription")(event.target.value)}
          error={errors.shortDescription}
        />
        <TextArea
          label="Description"
          hint="Une ligne commençant par « • » devient une puce sur la fiche."
          rows={8}
          maxLength={8000}
          value={values.description}
          onChange={(event) => set("description")(event.target.value)}
          error={errors.description}
        />
        <Input
          label="Garantie (mois)"
          hint="Vide tant que CIS-TECH ne l'a pas communiquée : rien n'est présumé."
          inputMode="numeric"
          className="sm:w-40"
          value={values.warrantyMonths}
          onChange={(event) => set("warrantyMonths")(event.target.value)}
          error={errors.warrantyMonths}
        />
      </fieldset>

      <FormMessage message={message} />
      <FormMessage message={saved} tone="success" />

      {readOnly ? null : (
        <div className="flex justify-end">
          <Button type="submit" loading={pending}>
            {props.mode === "create" ? "Créer le brouillon" : "Enregistrer"}
          </Button>
        </div>
      )}
    </form>
  );
}
