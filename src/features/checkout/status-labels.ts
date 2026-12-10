/** Libellés client des trois axes d'état (D-029). Formulation prudente : rien n'est promis. */
export const COMMERCIAL_LABELS: Record<string, string> = {
  request: "Demande reçue, en attente de confirmation",
  confirmed: "Commande confirmée par la boutique",
  cancelled: "Commande annulée",
  closed: "Commande terminée",
  dispute: "Réclamation en cours",
};

export const FULFILLMENT_LABELS: Record<string, string> = {
  unprepared: "Pas encore préparée",
  preparing: "En préparation",
  ready: "Prête à partir",
  shipped: "En cours de livraison",
  delivered: "Livrée",
  failed: "Livraison à reprogrammer",
  returning: "Retour en cours",
  returned: "Retournée",
};

export const PAYMENT_LABELS: Record<string, string> = {
  unpaid: "À régler à la livraison",
  pending: "Paiement en attente",
  partial: "Paiement partiel",
  paid: "Payée",
  refunding: "Remboursement en cours",
  partially_refunded: "Partiellement remboursée",
  refunded: "Remboursée",
  failed: "Paiement échoué",
};

const EVENT_PREFIX: Record<string, Record<string, string>> = {
  creation: { request: "Demande de commande enregistrée" },
  commercial: COMMERCIAL_LABELS,
  fulfillment: FULFILLMENT_LABELS,
  payment: PAYMENT_LABELS,
};

export function eventLabel(axis: string, value: string): string {
  return EVENT_PREFIX[axis]?.[value] ?? value;
}

/** Étapes visibles du suivi (barre de progression), dans l'ordre. */
export const TRACKING_STEPS = [
  { key: "request", label: "Reçue" },
  { key: "confirmed", label: "Confirmée" },
  { key: "preparing", label: "Préparée" },
  { key: "shipped", label: "En route" },
  { key: "delivered", label: "Livrée" },
] as const;

export function trackingProgress(commercial: string, fulfillment: string): number {
  if (fulfillment === "delivered" || fulfillment === "returned" || fulfillment === "returning")
    return 4;
  if (fulfillment === "shipped" || fulfillment === "failed") return 3;
  if (fulfillment === "preparing" || fulfillment === "ready") return 2;
  if (commercial === "confirmed" || commercial === "closed") return 1;
  return 0;
}
