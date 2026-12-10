"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { addOrderNoteAction, transitionOrderAction } from "@/features/orders/actions";
import type { OrderAction } from "@/features/orders/workflow";

interface Props {
  orderId: string;
  orderNumber: string;
  version: number;
  actions: OrderAction[];
  isDemo: boolean;
}

type Feedback = { tone: "success" | "error"; text: string } | null;

/**
 * Actions d'une commande. Les boutons ne sont qu'un raccourci : chaque transition est
 * revérifiée par le serveur (permission, version, règles, stock) dans une transaction.
 * La version attendue empêche d'écraser l'action d'un collègue (verrou optimiste).
 */
export function OrderActions({ orderId, orderNumber, version, actions, isDemo }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [selected, setSelected] = useState<OrderAction | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const reasonId = useId();

  function run(action: OrderAction, motive: string | null) {
    setFeedback(null);
    startTransition(async () => {
      const result = await transitionOrderAction({
        orderId,
        orderNumber,
        axis: action.axis,
        to: action.to,
        expectedVersion: version,
        reason: motive,
      });
      dialogRef.current?.close();
      if (result.ok) {
        setFeedback({ tone: "success", text: `${action.label} : fait.` });
      } else {
        setFeedback({ tone: "error", text: result.message });
      }
      router.refresh();
    });
  }

  function choose(action: OrderAction) {
    if (!action.confirm) {
      run(action, null);
      return;
    }
    setSelected(action);
    setReason("");
    setReasonError(null);
    dialogRef.current?.showModal();
  }

  function confirmSelected() {
    if (!selected) return;
    const motive = reason.trim();
    if (selected.requiresReason && motive === "") {
      setReasonError("Indiquez le motif : il sera conservé dans l'historique de la commande.");
      return;
    }
    run(selected, motive === "" ? null : motive);
  }

  // Une exception (réclamation, retour, annulation) n'est jamais mise en avant comme
  // « prochaine étape » : elle reste accessible, en action secondaire.
  const primary = actions[0]?.tone === "danger" ? undefined : actions[0];
  const others = primary ? actions.slice(1) : actions;

  return (
    <div className="flex flex-col gap-3">
      {actions.length === 0 ? (
        <p className="text-sm text-fg-muted">
          Aucune action disponible pour votre rôle à cette étape.
        </p>
      ) : (
        <>
          {primary ? (
            <Button
              size="lg"
              variant={primary.tone === "danger" ? "danger" : "primary"}
              className="w-full"
              loading={pending}
              onClick={() => choose(primary)}
            >
              {primary.label}
            </Button>
          ) : (
            <p className="text-sm text-fg-muted">
              Aucune étape en attente. En cas de problème signalé :
            </p>
          )}
          {others.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {others.map((action) => (
                <li key={`${action.axis}:${action.to}`}>
                  <Button
                    variant={action.tone === "danger" ? "ghost" : "secondary"}
                    className={
                      action.tone === "danger" ? "w-full text-danger hover:bg-danger-bg" : "w-full"
                    }
                    disabled={pending}
                    onClick={() => choose(action)}
                  >
                    {action.label}
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}

      <p role="status" aria-live="polite" className="min-h-5 text-sm">
        {feedback ? (
          <span className={feedback.tone === "success" ? "text-success" : "text-danger"}>
            {feedback.text}
          </span>
        ) : null}
      </p>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl bg-surface p-0 text-fg shadow-lg backdrop:bg-black/50"
        onClose={() => setSelected(null)}
      >
        {selected ? (
          <form
            method="dialog"
            className="flex flex-col gap-4 p-6"
            onSubmit={(event) => {
              event.preventDefault();
              confirmSelected();
            }}
          >
            <h2 id={titleId} className="font-display text-xl font-medium">
              {selected.label} ?
            </h2>
            <p className="text-fg-muted">
              Commande {orderNumber}. Cette action est enregistrée dans l&apos;historique avec votre
              nom
              {selected.axis === "payment"
                ? ". Vérifiez le montant reçu avant de valider."
                : selected.to === "cancelled"
                  ? " ; le stock réservé sera libéré."
                  : "."}
              {isDemo ? " Commande fictive : aucun client n'est prévenu." : null}
            </p>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={reasonId} className="text-sm font-medium">
                Motif{selected.requiresReason ? " (obligatoire)" : " (facultatif)"}
              </label>
              <textarea
                id={reasonId}
                value={reason}
                maxLength={500}
                rows={3}
                onChange={(event) => setReason(event.target.value)}
                aria-invalid={reasonError ? true : undefined}
                aria-describedby={reasonError ? `${reasonId}-error` : undefined}
                className="rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-fg"
              />
              {reasonError ? (
                <p
                  id={`${reasonId}-error`}
                  role="alert"
                  className="text-sm font-medium text-danger"
                >
                  {reasonError}
                </p>
              ) : null}
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" onClick={() => dialogRef.current?.close()}>
                Annuler
              </Button>
              <Button
                type="submit"
                variant={selected.tone === "danger" ? "danger" : "primary"}
                loading={pending}
              >
                Confirmer
              </Button>
            </div>
          </form>
        ) : null}
      </dialog>
    </div>
  );
}

/** Note interne horodatée : jamais visible du client. */
export function OrderNoteForm({ orderId, orderNumber }: { orderId: string; orderNumber: string }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<Feedback>(null);
  const id = useId();

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const text = note.trim();
        if (text === "") {
          setMessage({ tone: "error", text: "La note est vide." });
          return;
        }
        startTransition(async () => {
          const result = await addOrderNoteAction({ orderId, orderNumber, note: text });
          if (result.ok) {
            setNote("");
            setMessage({ tone: "success", text: "Note ajoutée à l'historique." });
            router.refresh();
          } else {
            setMessage({ tone: "error", text: result.message });
          }
        });
      }}
    >
      <label htmlFor={id} className="text-sm font-medium text-fg">
        Note interne (invisible pour le client)
      </label>
      <textarea
        id={id}
        value={note}
        maxLength={500}
        rows={2}
        onChange={(event) => setNote(event.target.value)}
        className="rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-fg"
      />
      <div className="flex items-center justify-between gap-3">
        <p role="status" aria-live="polite" className="text-sm">
          {message ? (
            <span className={message.tone === "success" ? "text-success" : "text-danger"}>
              {message.text}
            </span>
          ) : null}
        </p>
        <Button type="submit" variant="secondary" loading={pending}>
          Ajouter la note
        </Button>
      </div>
    </form>
  );
}
