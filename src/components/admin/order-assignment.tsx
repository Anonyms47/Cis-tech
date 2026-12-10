"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { assignOrderAction } from "@/features/orders/actions";

interface Props {
  orderId: string;
  orderNumber: string;
  version: number;
  assignedTo: string | null;
  currentUserId: string;
  /** Membres affectables ; vide si l'agent n'a qu'un droit de lecture. */
  assignees: { userId: string; displayName: string }[];
  /** Nom du responsable actuel, même s'il n'est plus affectable (compte désactivé). */
  assignedName: string | null;
  canManage: boolean;
  /** Commande annulée ou clôturée : l'affectation est figée. */
  frozen: boolean;
}

type Feedback = { tone: "success" | "error"; text: string } | null;

const NONE = "";

/**
 * Responsable du suivi d'une commande. Le choix n'est qu'une proposition : la base revérifie
 * le droit, l'éligibilité du membre, l'état et la version de la commande (D-046).
 */
export function OrderAssignment({
  orderId,
  orderNumber,
  version,
  assignedTo,
  currentUserId,
  assignees,
  assignedName,
  canManage,
  frozen,
}: Props) {
  const router = useRouter();
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [choice, setChoice] = useState(assignedTo ?? NONE);

  function submit(assignee: string | null, successText: string) {
    setFeedback(null);
    startTransition(async () => {
      const result = await assignOrderAction({
        orderId,
        orderNumber,
        assignee,
        expectedVersion: version,
      });
      setFeedback(
        result.ok
          ? { tone: "success", text: successText }
          : { tone: "error", text: result.message },
      );
      if (!result.ok && result.stale) setChoice(assignedTo ?? NONE);
      router.refresh();
    });
  }

  const nameOf = (userId: string) =>
    assignees.find((a) => a.userId === userId)?.displayName ?? "Membre de l'équipe";
  const canTakeIt = assignees.some((a) => a.userId === currentUserId);
  const current =
    assignedTo === null
      ? "Personne"
      : assignedTo === currentUserId
        ? `Vous (${assignedName ?? nameOf(assignedTo)})`
        : (assignedName ?? nameOf(assignedTo));

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        <span className="text-fg-muted">Responsable : </span>
        <strong className="font-semibold" data-testid="order-assignee">
          {current}
        </strong>
      </p>

      {frozen ? (
        <p className="text-sm text-fg-muted">
          Commande terminée : le responsable n&apos;est plus modifiable.
        </p>
      ) : !canManage ? (
        <p className="text-sm text-fg-muted">
          Votre rôle permet de consulter, pas d&apos;affecter.
        </p>
      ) : (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const assignee = choice === NONE ? null : choice;
            submit(
              assignee,
              assignee === null ? "Commande désaffectée." : `Affectée à ${nameOf(assignee)}.`,
            );
          }}
        >
          {canTakeIt && assignedTo !== currentUserId ? (
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              loading={pending}
              onClick={() => {
                setChoice(currentUserId);
                submit(currentUserId, "Vous suivez maintenant cette commande.");
              }}
            >
              M&apos;affecter
            </Button>
          ) : null}
          <label htmlFor={`${id}-assignee`} className="text-sm font-medium">
            Affecter à
          </label>
          <div className="flex gap-2">
            <select
              id={`${id}-assignee`}
              value={choice}
              disabled={pending}
              onChange={(event) => setChoice(event.target.value)}
              className="h-11 min-w-0 flex-1 rounded-md border border-line-strong bg-surface px-3 text-base text-fg"
            >
              <option value={NONE}>Personne (non affectée)</option>
              {assignees.map((a) => (
                <option key={a.userId} value={a.userId}>
                  {a.displayName}
                  {a.userId === currentUserId ? " (vous)" : ""}
                </option>
              ))}
            </select>
            <Button
              type="submit"
              variant="secondary"
              disabled={pending || choice === (assignedTo ?? NONE)}
            >
              Valider
            </Button>
          </div>
        </form>
      )}

      <p role="status" aria-live="polite" className="min-h-5 text-sm">
        {feedback ? (
          <span className={feedback.tone === "success" ? "text-success" : "text-danger"}>
            {feedback.text}
          </span>
        ) : null}
      </p>
    </div>
  );
}
