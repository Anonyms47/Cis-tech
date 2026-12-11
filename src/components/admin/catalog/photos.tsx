"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  deleteProductImageAction,
  updateProductImageAction,
  uploadProductImageAction,
} from "@/features/catalog/admin-actions";

import { FormMessage, SelectField } from "./fields";

/**
 * Photos d'un produit (AD-02, D-055). L'équipe envoie un fichier JPEG, PNG ou WebP : le serveur
 * le vérifie, le réencode (WebP sans métadonnées) et crée une miniature. En démonstration, la photo
 * est fictive et signalée ; les photos relevées sur le site officiel restent intouchables.
 */

interface ProductRef {
  productId: string;
  slug: string;
  version: number;
}

export interface PhotoItem {
  id: string;
  thumbSrc: string;
  alt: string;
  width: number;
  height: number;
  presentation: "packshot" | "scene";
  isDemo: boolean;
}

export function PhotoList({
  product,
  photos,
  editable,
  sourceLocked,
}: {
  product: ProductRef;
  photos: readonly PhotoItem[];
  editable: boolean;
  /** Démonstration : les photos relevées ne se modifient pas et ne se déplacent pas. */
  sourceLocked: boolean;
}) {
  if (photos.length === 0) {
    return (
      <p className="text-sm text-fg-muted">
        Aucune photo : la boutique affiche un visuel neutre au nom du produit.
      </p>
    );
  }
  return (
    <ol className="flex flex-col divide-y divide-line" aria-label="Photos du produit, dans l'ordre">
      {photos.map((photo, index) => {
        const locked = sourceLocked && !photo.isDemo;
        const neighbourLocked = (offset: number) => {
          const other = photos[index + offset];
          return !other || (sourceLocked && !other.isDemo);
        };
        return (
          <li key={photo.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-start">
            <div className="chamfer chamfer-sm relative size-24 shrink-0 overflow-hidden bg-surface-muted">
              {/* Lecture privée (brouillons compris) : pas d'optimiseur partagé ici. */}
              <Image
                src={photo.thumbSrc}
                alt={photo.alt}
                fill
                unoptimized
                sizes="96px"
                className="object-contain p-1"
              />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-fg">
                  Photo {index + 1}
                  {index === 0 ? " (principale)" : ""}
                </span>
                <Badge tone="neutral">
                  {photo.presentation === "scene" ? "En situation" : "Packshot"}
                </Badge>
                {photo.isDemo ? (
                  <Badge tone="demo">[DÉMO]</Badge>
                ) : (
                  <Badge tone="neutral">Relevée</Badge>
                )}
              </div>
              {editable && !locked ? (
                <PhotoEditor
                  product={product}
                  photo={photo}
                  canMoveUp={!neighbourLocked(-1)}
                  canMoveDown={!neighbourLocked(1)}
                  index={index}
                />
              ) : (
                <p className="text-sm break-words text-fg-muted">{photo.alt}</p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function PhotoEditor({
  product,
  photo,
  canMoveUp,
  canMoveDown,
  index,
}: {
  product: ProductRef;
  photo: PhotoItem;
  canMoveUp: boolean;
  canMoveDown: boolean;
  index: number;
}) {
  const router = useRouter();
  const [alt, setAlt] = useState(photo.alt);
  const [error, setError] = useState<string | undefined>(undefined);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const label = `photo ${index + 1}`;

  const run = (
    action: () => Promise<{ ok: boolean; message?: string; fieldErrors?: Record<string, string> }>,
  ) => {
    setError(undefined);
    setMessage(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setError(result.fieldErrors?.alt);
        if (!result.fieldErrors?.alt) setMessage(result.message ?? "Action impossible.");
      }
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <form
        noValidate
        className="flex flex-col gap-2 sm:flex-row sm:items-start"
        onSubmit={(event) => {
          event.preventDefault();
          run(() => updateProductImageAction({ ...product, imageId: photo.id, alt, move: 0 }));
        }}
      >
        <div className="min-w-0 flex-1">
          <Input
            label={`Texte alternatif de la ${label}`}
            value={alt}
            maxLength={250}
            onChange={(event) => setAlt(event.target.value)}
            error={error}
          />
        </div>
        <Button
          type="submit"
          variant="secondary"
          loading={pending}
          disabled={alt.trim() === photo.alt}
          className="sm:mt-7"
        >
          Enregistrer<span className="sr-only"> le texte de la {label}</span>
        </Button>
      </form>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="ghost"
          disabled={!canMoveUp || pending}
          onClick={() =>
            run(() =>
              updateProductImageAction({ ...product, imageId: photo.id, alt: null, move: -1 }),
            )
          }
        >
          Monter<span className="sr-only"> la {label}</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={!canMoveDown || pending}
          onClick={() =>
            run(() =>
              updateProductImageAction({ ...product, imageId: photo.id, alt: null, move: 1 }),
            )
          }
        >
          Descendre<span className="sr-only"> la {label}</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={pending}
          onClick={() => {
            if (!window.confirm("Supprimer définitivement cette photo ?")) return;
            run(() => deleteProductImageAction({ ...product, imageId: photo.id }));
          }}
        >
          Supprimer<span className="sr-only"> la {label}</span>
        </Button>
      </div>
      <FormMessage message={message} />
    </div>
  );
}

/** Envoi d'une photo : fichier, description, type et confirmation des droits d'usage. */
export function PhotoUploadForm({ product, full }: { product: ProductRef; full: boolean }) {
  const router = useRouter();
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (full) {
    return (
      <p className="text-sm text-fg-muted">12 photos au plus : supprimez-en une d&apos;abord.</p>
    );
  }

  return (
    <form
      ref={formRef}
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        data.set("productId", product.productId);
        data.set("version", String(product.version));
        data.set("slug", product.slug);
        setErrors({});
        setMessage(null);
        setNotice(null);
        startTransition(async () => {
          const result = await uploadProductImageAction(data);
          if (result.ok) {
            formRef.current?.reset();
            setNotice(result.isDemo ? "Photo ajoutée (fictive, démonstration)." : "Photo ajoutée.");
            router.refresh();
            return;
          }
          setErrors(result.fieldErrors ?? {});
          if (!result.fieldErrors) setMessage(result.message);
          if (result.conflict) router.refresh();
        });
      }}
    >
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-file`} className="text-sm font-medium text-fg">
          Fichier
        </label>
        <input
          id={`${id}-file`}
          name="photo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          required
          aria-describedby={`${id}-file-hint${errors.photo ? ` ${id}-file-error` : ""}`}
          aria-invalid={errors.photo ? true : undefined}
          className="min-h-11 text-sm text-fg file:mr-3 file:min-h-11 file:rounded-sm file:border file:border-line file:bg-surface file:px-4 file:text-sm file:font-medium file:text-fg"
        />
        <p id={`${id}-file-hint`} className="text-xs text-fg-muted">
          JPEG, PNG ou WebP, 8 Mo au plus, 200 px de côté au minimum. Réenregistrée en WebP, sans
          métadonnées (position GPS, appareil).
        </p>
        {errors.photo ? (
          <p id={`${id}-file-error`} className="text-sm text-danger">
            {errors.photo}
          </p>
        ) : null}
      </div>
      <Input
        name="alt"
        label="Texte alternatif"
        hint="Ce que montre la photo, pour les personnes qui ne la voient pas."
        maxLength={250}
        required
        error={errors.alt}
      />
      <SelectField
        label="Type de photo"
        name="presentation"
        defaultValue="packshot"
        error={errors.presentation}
      >
        <option value="packshot">Packshot (produit seul, fond clair)</option>
        <option value="scene">En situation</option>
      </SelectField>
      <div className="flex flex-col gap-1">
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            name="rights"
            className="size-5 accent-[var(--color-interactive)]"
            aria-describedby={errors.rights ? `${id}-rights-error` : undefined}
            aria-invalid={errors.rights ? true : undefined}
          />
          <span className="text-sm font-medium">
            J&apos;ai le droit d&apos;utiliser cette photo sur la boutique
          </span>
        </label>
        {errors.rights ? (
          <p id={`${id}-rights-error`} className="text-sm text-danger">
            {errors.rights}
          </p>
        ) : null}
      </div>
      <FormMessage message={message} />
      <FormMessage message={notice} tone="success" />
      <div>
        <Button type="submit" variant="secondary" loading={pending}>
          Ajouter la photo
        </Button>
      </div>
    </form>
  );
}
