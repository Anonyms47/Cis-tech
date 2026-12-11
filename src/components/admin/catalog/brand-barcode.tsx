"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  saveBrandAction,
  setProductBrandAction,
  setVariantBarcodeAction,
} from "@/features/catalog/admin-actions";

import { FormMessage, SelectField } from "./fields";

interface ProductRef {
  productId: string;
  slug: string;
  version: number;
}

export interface BrandOption {
  id: string;
  name: string;
  isDemo: boolean;
}

/** Marque d'un produit : liste des marques actives, « Aucune » pour retirer. */
export function BrandPicker({
  product,
  brands,
  current,
}: {
  product: ProductRef;
  brands: readonly BrandOption[];
  current: string | null;
}) {
  const router = useRouter();
  const [value, setValue] = useState(current ?? "");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setMessage(null);
        startTransition(async () => {
          const result = await setProductBrandAction({
            ...product,
            brandId: value === "" ? null : value,
          });
          if (!result.ok) setMessage(result.message);
          router.refresh();
        });
      }}
    >
      <SelectField
        label="Marque"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        hint={
          brands.length === 0
            ? "Aucune marque active : créez-en une dans « Gérer les marques »."
            : "Seulement si la marque est connue avec certitude."
        }
      >
        <option value="">Aucune (inconnue)</option>
        {brands.map((brand) => (
          <option key={brand.id} value={brand.id}>
            {brand.name}
            {brand.isDemo ? " [DÉMO]" : ""}
          </option>
        ))}
      </SelectField>
      <FormMessage message={message} />
      <div>
        <Button
          type="submit"
          variant="secondary"
          loading={pending}
          disabled={value === (current ?? "")}
        >
          Enregistrer la marque
        </Button>
      </div>
    </form>
  );
}

/** Code-barres d'une variante : GTIN saisi (clé vérifiée en base) ou code interne généré. */
export function BarcodeEditor({
  product,
  variantId,
  label,
  barcode,
}: {
  product: ProductRef;
  variantId: string;
  label: string;
  barcode: string | null;
}) {
  const router = useRouter();
  const id = useId();
  const [value, setValue] = useState(barcode ?? "");
  const [error, setError] = useState<string | undefined>(undefined);
  const [pending, startTransition] = useTransition();

  function submit(input: { barcode: string | null; generate: boolean }) {
    setError(undefined);
    startTransition(async () => {
      const result = await setVariantBarcodeAction({ ...product, variantId, ...input });
      if (result.ok) {
        setValue(result.barcode ?? "");
        router.refresh();
        return;
      }
      setError(result.fieldErrors?.barcode ?? result.message);
      if (result.conflict) router.refresh();
    });
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-2 sm:flex-row sm:items-start"
      onSubmit={(event) => {
        event.preventDefault();
        submit({ barcode: value.trim() === "" ? null : value, generate: false });
      }}
    >
      <div className="sm:w-56">
        <Input
          id={id}
          label={`Code-barres de ${label}`}
          hideLabel
          inputMode="numeric"
          autoComplete="off"
          placeholder="Aucun"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          error={error}
          className="h-11 font-mono"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="secondary" loading={pending}>
          Enregistrer<span className="sr-only"> le code-barres de {label}</span>
        </Button>
        {barcode === null ? (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => submit({ barcode: null, generate: true })}
          >
            Générer un code interne<span className="sr-only"> pour {label}</span>
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => submit({ barcode: null, generate: false })}
          >
            Retirer<span className="sr-only"> le code-barres de {label}</span>
          </Button>
        )}
      </div>
    </form>
  );
}

/** Création d'une marque (fictive en démonstration). */
export function BrandCreateForm() {
  const router = useRouter();
  const id = useId();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      noValidate
      className="flex flex-col gap-3 sm:flex-row sm:items-start"
      onSubmit={(event) => {
        event.preventDefault();
        setError(undefined);
        setNotice(null);
        startTransition(async () => {
          const result = await saveBrandAction({ brandId: null, name, isActive: true });
          if (result.ok) {
            setName("");
            setNotice(result.isDemo ? "Marque créée (fictive, démonstration)." : "Marque créée.");
            router.refresh();
            return;
          }
          setError(result.fieldErrors?.name ?? result.message);
        });
      }}
    >
      <div className="sm:w-80">
        <Input
          id={id}
          label="Nom de la nouvelle marque"
          value={name}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
          error={error}
        />
      </div>
      <div className="sm:pt-7">
        <Button type="submit" loading={pending}>
          Créer la marque
        </Button>
      </div>
      {notice ? (
        <p role="status" className="text-sm font-medium text-success sm:pt-9">
          {notice}
        </p>
      ) : null}
    </form>
  );
}

/** Une marque : renommer, activer ou désactiver. */
export function BrandRowEditor({
  brand,
}: {
  brand: { id: string; name: string; isActive: boolean; isDemo: boolean; productCount: number };
}) {
  const router = useRouter();
  const id = useId();
  const [name, setName] = useState(brand.name);
  const [error, setError] = useState<string | undefined>(undefined);
  const [pending, startTransition] = useTransition();

  function save(isActive: boolean) {
    setError(undefined);
    startTransition(async () => {
      const result = await saveBrandAction({ brandId: brand.id, name, isActive });
      if (result.ok) {
        router.refresh();
        return;
      }
      setError(result.fieldErrors?.name ?? result.message);
    });
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start"
      onSubmit={(event) => {
        event.preventDefault();
        save(brand.isActive);
      }}
    >
      <div className="min-w-0 flex-1 sm:max-w-xl">
        <Input
          id={id}
          label={`Nom de la marque ${brand.name}`}
          hideLabel
          value={name}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
          error={error}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:min-h-11">
        {brand.isDemo ? <Badge tone="demo">[DÉMO]</Badge> : null}
        <Badge tone={brand.isActive ? "success" : "neutral"}>
          {brand.isActive ? "Active" : "Désactivée"}
        </Badge>
        <span className="text-sm text-fg-muted">
          {brand.productCount} produit{brand.productCount > 1 ? "s" : ""}
        </span>
      </div>
      <div className="flex flex-wrap gap-2 sm:ml-auto">
        <Button type="submit" variant="secondary" loading={pending} disabled={name === brand.name}>
          Renommer<span className="sr-only"> {brand.name}</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={pending}
          onClick={() => save(!brand.isActive)}
        >
          {brand.isActive ? "Désactiver" : "Réactiver"}
          <span className="sr-only"> {brand.name}</span>
        </Button>
      </div>
    </form>
  );
}
