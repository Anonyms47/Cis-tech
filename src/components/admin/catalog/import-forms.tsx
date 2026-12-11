"use client";

import { FileUp } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import {
  applyImportAction,
  setImportMappingAction,
  uploadImportAction,
} from "@/features/catalog/import/actions";
import {
  type ColumnMapping,
  IMPORT_FIELD_INFO,
  IMPORT_FIELDS,
} from "@/features/catalog/import/format";

import { FormMessage } from "./fields";

/** Dépôt d'un fichier : analyse serveur puis ouverture de l'aperçu (aucune écriture au catalogue). */
export function ImportUploadForm() {
  const router = useRouter();
  const id = useId();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setMessage(null);
        startTransition(async () => {
          const result = await uploadImportAction(data);
          if (result.ok && result.batchId) {
            router.push(`/admin/catalogue/import?lot=${result.batchId}` as Route);
            return;
          }
          setMessage(result.ok ? "Fichier non analysé." : result.message);
        });
      }}
    >
      <label htmlFor={`${id}-file`} className="text-sm font-medium text-fg">
        Fichier à importer (.csv ou .xlsx, 2 Mo et 1 000 lignes au plus)
      </label>
      <input
        id={`${id}-file`}
        name="fichier"
        type="file"
        required
        accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        aria-describedby={`${id}-hint`}
        className="min-h-11 rounded-md border border-line-strong bg-surface p-2 text-sm text-fg file:mr-3 file:min-h-9 file:rounded file:border-0 file:bg-surface-muted file:px-3 file:text-sm file:font-medium file:text-fg"
      />
      <p id={`${id}-hint`} className="text-sm text-fg-muted">
        Rien n&apos;est modifié à cette étape : vous verrez d&apos;abord l&apos;aperçu des
        créations, mises à jour et rejets.
      </p>
      <FormMessage message={message} />
      <div>
        <Button type="submit" loading={pending}>
          <FileUp aria-hidden="true" className="size-4" />
          Analyser le fichier
        </Button>
      </div>
    </form>
  );
}

/** Association colonne du fichier → champ du catalogue ; l'aperçu est recalculé. */
export function ImportMappingForm({
  batchId,
  headers,
  mapping,
}: {
  batchId: string;
  headers: readonly string[];
  mapping: ColumnMapping;
}) {
  const router = useRouter();
  const id = useId();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const letter = (i: number) =>
    i < 26
      ? String.fromCharCode(65 + i)
      : `${String.fromCharCode(64 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const next: Record<string, string> = {};
        for (const field of IMPORT_FIELDS) next[field] = String(data.get(field) ?? "");
        setMessage(null);
        startTransition(async () => {
          const result = await setImportMappingAction({ batchId, mapping: next });
          if (result.ok) router.refresh();
          else setMessage(result.message);
        });
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {IMPORT_FIELDS.map((field) => (
          <div key={field} className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-${field}`} className="text-sm font-medium text-fg">
              {IMPORT_FIELD_INFO[field].label}
            </label>
            <select
              id={`${id}-${field}`}
              name={field}
              defaultValue={mapping[field] === undefined ? "" : String(mapping[field])}
              aria-describedby={`${id}-${field}-help`}
              className="h-11 rounded-md border border-line-strong bg-surface px-3 text-base text-fg"
            >
              <option value="">— Ne pas importer —</option>
              {headers.map((header, index) => (
                <option key={index} value={index}>
                  Colonne {letter(index)} · {header || "(sans titre)"}
                </option>
              ))}
            </select>
            <p id={`${id}-${field}-help`} className="text-xs text-fg-muted">
              {IMPORT_FIELD_INFO[field].help}
            </p>
          </div>
        ))}
      </div>
      <FormMessage message={message} />
      <div>
        <Button type="submit" variant="secondary" loading={pending}>
          Mettre à jour l&apos;aperçu
        </Button>
      </div>
    </form>
  );
}

/** Confirmation explicite ; l'empreinte garantit que l'on applique l'aperçu affiché. */
export function ImportApplyButton({
  batchId,
  hash,
  creations,
  updates,
  rejects,
}: {
  batchId: string;
  hash: string;
  creations: number;
  updates: number;
  rejects: number;
}) {
  const router = useRouter();
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const total = creations + updates;

  function apply() {
    setMessage(null);
    startTransition(async () => {
      const result = await applyImportAction({ batchId, hash });
      dialogRef.current?.close();
      if (result.ok) {
        router.refresh();
        return;
      }
      setMessage(result.message);
      if (result.stale) router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <FormMessage message={message} />
      <div>
        <Button onClick={() => dialogRef.current?.showModal()} disabled={total === 0 || pending}>
          Appliquer {total} ligne{total > 1 ? "s" : ""}
        </Button>
      </div>
      {total === 0 ? (
        <p className="text-sm text-fg-muted">Aucune ligne à appliquer pour l&apos;instant.</p>
      ) : null}
      <dialog
        ref={dialogRef}
        aria-labelledby={`${id}-title`}
        className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl bg-surface p-6 text-left text-fg shadow-lg backdrop:bg-black/50"
      >
        <h2 id={`${id}-title`} className="font-display text-xl font-medium">
          Appliquer l&apos;import ?
        </h2>
        <ul className="mt-3 flex flex-col gap-1 text-sm">
          <li>
            {creations} création{creations > 1 ? "s" : ""} de variante (produits en brouillon)
          </li>
          <li>
            {updates} mise{updates > 1 ? "s" : ""} à jour
          </li>
          {rejects > 0 ? (
            <li>
              {rejects} ligne{rejects > 1 ? "s" : ""} rejetée{rejects > 1 ? "s" : ""}, non appliquée
              {rejects > 1 ? "s" : ""}
            </li>
          ) : null}
        </ul>
        <p className="mt-3 text-sm text-fg-muted">
          Tout est appliqué d&apos;un bloc, ou rien si un produit a changé entre-temps.
        </p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={() => dialogRef.current?.close()}>
            Annuler
          </Button>
          <Button onClick={apply} loading={pending}>
            Confirmer l&apos;import
          </Button>
        </div>
      </dialog>
    </div>
  );
}
