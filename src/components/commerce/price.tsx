import { formatXof, type Xof } from "@/lib/commerce/money";
import { cn } from "@/lib/utils/cn";

type PriceProps = {
  amount: Xof;
  /** Prix barré (avant promotion). Uniquement si la promotion est réelle et validée. */
  compareAt?: Xof | undefined;
  /** Prix issu de données fictives : signalé visuellement et aux lecteurs d'écran. */
  fictitious?: boolean;
  className?: string;
};

/**
 * Affichage d'un prix en F CFA. Fondation provisoire : la mise en forme définitive
 * des prix sera conçue en phase 1. Le montant affiché ne fait jamais foi pour la
 * commande : il est recalculé côté serveur.
 */
export function Price({ amount, compareAt, fictitious = false, className }: PriceProps) {
  const hasDiscount = compareAt !== undefined && compareAt > amount;
  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-2 tabular-nums", className)}>
      <span className="font-semibold">{formatXof(amount)}</span>
      {hasDiscount ? (
        <s className="text-sm text-fg-muted">
          <span className="sr-only">Prix précédent : </span>
          {formatXof(compareAt)}
        </s>
      ) : null}
      {fictitious ? (
        <span className="text-xs font-medium text-warning">
          <span aria-hidden="true">· </span>prix fictif
        </span>
      ) : null}
    </span>
  );
}
