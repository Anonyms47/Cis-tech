"use client";

import { Download, FileText } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { issueDocumentAction, voidDocumentAction } from "@/features/documents/actions";
import { formatShortDateTime } from "@/lib/locale/dates";
import { DOCUMENT_TITLES as LABELS, type DocumentKind } from "@/features/documents/kinds";

export interface OrderDocumentItem {
  id: string;
  kind: DocumentKind;
  number: string;
  version: number;
  issuedAt: Date;
  issuedBy: string;
  voided: { at: Date; reason: string } | null;
  superseded: boolean;
}

interface Props {
  orderId: string;
  orderNumber: string;
  documents: OrderDocumentItem[];
  /** Types émissibles à l'étape actuelle (la base revérifie). */
  available: DocumentKind[];
  canManage: boolean;
  /** Raison affichée quand aucun type n'est émissible. */
  unavailableHint: string | null;
}

type Feedback = { tone: "success" | "error"; text: string; number?: string } | null;

/**
 * Documents d'une commande : émission, consultation (PDF privé), annulation motivée.
 * Les boutons ne sont qu'un raccourci : conditions, numérotation et contenu figé sont
 * appliqués par la base (D-048).
 */
export function OrderDocuments({
  orderId,
  orderNumber,
  documents,
  available,
  canManage,
  unavailableHint,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [voiding, setVoiding] = useState<OrderDocumentItem | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const id = useId();

  function issue(kind: DocumentKind) {
    setFeedback(null);
    startTransition(async () => {
      const result = await issueDocumentAction({ orderId, orderNumber, kind });
      setFeedback(
        result.ok
          ? {
              tone: "success",
              number: result.number,
              text: result.created
                ? `${LABELS[kind]} ${result.number} émis.`
                : `Déjà à jour : la commande n'a pas changé depuis ${result.number}.`,
            }
          : { tone: "error", text: result.message },
      );
      router.refresh();
    });
  }

  function openVoid(document: OrderDocumentItem) {
    setVoiding(document);
    setReason("");
    setReasonError(null);
    dialogRef.current?.showModal();
  }

  function confirmVoid() {
    if (!voiding) return;
    const motive = reason.trim();
    if (motive === "") {
      setReasonError("Indiquez le motif : il figurera sur le document annulé.");
      return;
    }
    startTransition(async () => {
      const result = await voidDocumentAction({
        documentId: voiding.id,
        orderNumber,
        reason: motive,
      });
      dialogRef.current?.close();
      setFeedback(
        result.ok
          ? { tone: "success", text: `${voiding.number} annulé (conservé dans l'historique).` }
          : { tone: "error", text: result.message },
      );
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {documents.length === 0 ? (
        <p className="text-sm text-fg-muted">Aucun document émis pour cette commande.</p>
      ) : (
        <ul className="-mx-2 flex flex-col divide-y divide-line" aria-label="Documents émis">
          {documents.map((document) => {
            const href = `/admin/documents/${document.number}` as Route;
            const active = !document.voided && !document.superseded;
            return (
              <li
                key={document.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-3"
              >
                <FileText aria-hidden="true" className="size-5 shrink-0 text-fg-muted" />
                <div className="min-w-0 flex-1">
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener"
                    className="font-medium text-fg underline-offset-4 hover:underline"
                  >
                    {LABELS[document.kind]} {document.number}
                    <span className="sr-only"> (PDF, nouvel onglet)</span>
                  </a>
                  <p className="text-sm text-fg-muted">
                    {document.version > 1 ? `Version ${document.version} · ` : ""}
                    {formatShortDateTime(document.issuedAt)} · {document.issuedBy}
                  </p>
                  {document.voided ? (
                    <p className="text-sm font-medium text-danger">
                      Annulé : {document.voided.reason}
                    </p>
                  ) : document.superseded ? (
                    <p className="text-sm text-fg-muted">Remplacé par une version plus récente</p>
                  ) : null}
                </div>
                <div className="flex items-center gap-1">
                  <a
                    href={`${href}?telecharger=1` as Route}
                    className="inline-flex size-11 items-center justify-center rounded-md text-fg hover:bg-surface-muted"
                  >
                    <Download aria-hidden="true" className="size-5" />
                    <span className="sr-only">Télécharger {document.number}</span>
                  </a>
                  {canManage && active ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="min-h-11 text-danger hover:bg-danger-bg sm:min-h-9"
                      disabled={pending}
                      onClick={() => openVoid(document)}
                    >
                      Annuler<span className="sr-only"> {document.number}</span>
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {canManage ? (
        available.length > 0 ? (
          <div className="flex flex-col gap-2">
            {available.map((kind) => {
              const exists = documents.some((d) => d.kind === kind && !d.voided);
              return (
                <Button
                  key={kind}
                  variant="secondary"
                  className="w-full"
                  disabled={pending}
                  onClick={() => issue(kind)}
                >
                  {exists
                    ? `Mettre à jour le ${LABELS[kind].toLowerCase()}`
                    : `Émettre le ${LABELS[kind].toLowerCase()}`}
                </Button>
              );
            })}
          </div>
        ) : unavailableHint ? (
          <p className="text-sm text-fg-muted">{unavailableHint}</p>
        ) : null
      ) : null}

      <p role="status" aria-live="polite" className="min-h-5 text-sm">
        {feedback ? (
          <span className={feedback.tone === "success" ? "text-success" : "text-danger"}>
            {feedback.text}
            {feedback.number ? (
              <>
                {" "}
                <a
                  href={`/admin/documents/${feedback.number}`}
                  target="_blank"
                  rel="noopener"
                  className="font-medium underline underline-offset-4"
                >
                  Ouvrir le PDF<span className="sr-only"> (nouvel onglet)</span>
                </a>
              </>
            ) : null}
          </span>
        ) : null}
      </p>

      <dialog
        ref={dialogRef}
        aria-labelledby={`${id}-title`}
        className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl bg-surface p-0 text-fg shadow-lg backdrop:bg-black/50"
        onClose={() => setVoiding(null)}
      >
        {voiding ? (
          <form
            method="dialog"
            className="flex flex-col gap-4 p-6"
            onSubmit={(event) => {
              event.preventDefault();
              confirmVoid();
            }}
          >
            <div>
              <h2 id={`${id}-title`} className="font-display text-xl font-medium">
                Annuler {voiding.number} ?
              </h2>
              <p className="mt-1 text-sm text-fg-muted">
                Le document reste consultable, marqué « annulé » avec votre motif. Il ne peut pas
                être rétabli : émettez-en un nouveau si besoin.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-reason`} className="text-sm font-medium">
                Motif (obligatoire)
              </label>
              <textarea
                id={`${id}-reason`}
                value={reason}
                maxLength={500}
                rows={3}
                aria-invalid={reasonError ? true : undefined}
                aria-describedby={reasonError ? `${id}-error` : undefined}
                onChange={(event) => setReason(event.target.value)}
                className="rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-fg"
              />
              {reasonError ? (
                <p id={`${id}-error`} role="alert" className="text-sm font-medium text-danger">
                  {reasonError}
                </p>
              ) : null}
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" type="button" onClick={() => dialogRef.current?.close()}>
                Retour
              </Button>
              <Button variant="danger" type="submit" loading={pending}>
                Annuler le document
              </Button>
            </div>
          </form>
        ) : null}
      </dialog>
    </div>
  );
}
