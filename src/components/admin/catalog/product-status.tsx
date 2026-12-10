"use client";

import { Check, Circle, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { setProductStatusAction } from "@/features/catalog/admin-actions";
import { type ProductStatus } from "@/features/catalog/admin-rules";

import { FormMessage } from "./fields";

interface ChecklistItem {
  key: string;
  label: string;
  ok: boolean;
  blocking: boolean;
}

interface Props {
  productId: string;
  slug: string;
  version: number;
  status: ProductStatus;
  checklist: ChecklistItem[];
  canWrite: boolean;
}

/**
 * Publication d'un produit. Le bouton « Publier » n'est proposé que si les conditions
 * bloquantes sont remplies ; la base les revérifie (catégorie, variante active).
 * Archiver retire le produit de la boutique sans rien supprimer (commandes, documents, stock).
 */
export function ProductStatusControls({
  productId,
  slug,
  version,
  status,
  checklist,
  canWrite,
}: Props) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const id = useId();
  const blocked = checklist.some((item) => item.blocking && !item.ok);

  function change(next: ProductStatus) {
    setMessage(null);
    startTransition(async () => {
      const result = await setProductStatusAction({ productId, slug, version, status: next });
      dialogRef.current?.close();
      if (!result.ok) setMessage(result.message);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {status !== "archived" ? (
        <ul className="flex flex-col gap-2" aria-label="Avant publication">
          {checklist.map((item) => (
            <li key={item.key} className="flex items-start gap-2.5 text-sm">
              {item.ok ? (
                <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
              ) : item.blocking ? (
                <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger" />
              ) : (
                <Circle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fg-muted" />
              )}
              <span className={item.ok ? "text-fg" : "text-fg-muted"}>
                {item.label}
                <span className="sr-only">
                  {item.ok
                    ? " : fait"
                    : item.blocking
                      ? " : manquant, bloque la publication"
                      : " : manquant"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-fg-muted">
          Produit retiré de la boutique. Les commandes, documents et mouvements de stock qui le
          citent sont conservés.
        </p>
      )}

      <FormMessage message={message} />

      {canWrite ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {status === "draft" ? (
            <Button onClick={() => change("active")} loading={pending} disabled={blocked}>
              Publier sur la boutique
            </Button>
          ) : null}
          {status === "active" ? (
            <Button variant="secondary" onClick={() => change("draft")} loading={pending}>
              Retirer de la vente (brouillon)
            </Button>
          ) : null}
          {status === "archived" ? (
            <Button variant="secondary" onClick={() => change("draft")} loading={pending}>
              Restaurer en brouillon
            </Button>
          ) : (
            <Button
              variant="ghost"
              onClick={() => dialogRef.current?.showModal()}
              disabled={pending}
            >
              Archiver
            </Button>
          )}
        </div>
      ) : null}
      {canWrite && status === "draft" && blocked ? (
        <p className="text-sm text-fg-muted">Complétez les points signalés pour publier.</p>
      ) : null}

      <dialog
        ref={dialogRef}
        aria-labelledby={`${id}-title`}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl bg-surface p-6 text-left text-fg shadow-lg backdrop:bg-black/50"
      >
        <h2 id={`${id}-title`} className="font-display text-xl font-medium">
          Archiver ce produit ?
        </h2>
        <p className="mt-2 text-sm text-fg-muted">
          Il disparaît de la boutique et des listes de l&apos;équipe « En cours ». Rien n&apos;est
          supprimé : vous pourrez le restaurer en brouillon.
        </p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={() => dialogRef.current?.close()}>
            Annuler
          </Button>
          <Button variant="danger" onClick={() => change("archived")} loading={pending}>
            Archiver
          </Button>
        </div>
      </dialog>
    </div>
  );
}
