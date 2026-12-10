/**
 * Flux de traitement des commandes côté équipe — logique PURE, testée.
 * La base (`order_transition_rules`, `public.order_transition`) fait foi : ce module ne fait
 * qu'ordonner et libeller les transitions qu'elle autorise, et masquer celles qui seraient
 * refusées à coup sûr (incohérence entre axes, permission absente).
 */

export type Axis = "commercial" | "fulfillment" | "payment";

export interface OrderAxes {
  commercial: string;
  fulfillment: string;
  payment: string;
}

export interface TransitionRule {
  axis: Axis;
  from: string;
  to: string;
  requiresReason: boolean;
}

export type ActionTone = "primary" | "neutral" | "danger";

export interface OrderAction {
  axis: Axis;
  to: string;
  label: string;
  tone: ActionTone;
  requiresReason: boolean;
  /** Demande une confirmation explicite (action à effet difficilement réversible). */
  confirm: boolean;
}

// ---------------------------------------------------------------------------
// Files de travail (tableau de bord et filtres de la liste)
// ---------------------------------------------------------------------------

/** Une clause = conjonction de contraintes ; une file = disjonction de clauses. */
export type QueueClause = Partial<Record<Axis, readonly string[]>>;

export const ORDER_QUEUES = [
  {
    key: "a-confirmer",
    label: "À confirmer",
    hint: "Demandes reçues : vérifier le stock et rappeler le client.",
    clauses: [{ commercial: ["request"] }],
  },
  {
    key: "a-preparer",
    label: "À préparer",
    hint: "Confirmées, stock réservé, pas encore prêtes.",
    clauses: [{ commercial: ["confirmed"], fulfillment: ["unprepared", "preparing"] }],
  },
  {
    key: "pretes",
    label: "Prêtes à partir",
    hint: "À remettre au livreur.",
    clauses: [{ commercial: ["confirmed"], fulfillment: ["ready"] }],
  },
  {
    key: "en-livraison",
    label: "En livraison",
    hint: "Remises au livreur, livraison à confirmer.",
    clauses: [{ fulfillment: ["shipped"] }],
  },
  {
    key: "a-encaisser",
    label: "À encaisser ou clôturer",
    hint: "Livrées : enregistrer l'encaissement puis clôturer.",
    clauses: [{ commercial: ["confirmed"], fulfillment: ["delivered"] }],
  },
  {
    key: "incidents",
    label: "Incidents",
    hint: "Échecs de livraison, retours et réclamations.",
    clauses: [
      { fulfillment: ["failed", "returning"] },
      { commercial: ["dispute"] },
      { payment: ["failed", "refunding"] },
    ],
  },
  {
    key: "terminees",
    label: "Terminées",
    hint: "Clôturées.",
    clauses: [{ commercial: ["closed"] }],
  },
  {
    key: "annulees",
    label: "Annulées",
    hint: "Annulées avant expédition.",
    clauses: [{ commercial: ["cancelled"] }],
  },
] as const satisfies readonly {
  key: string;
  label: string;
  hint: string;
  clauses: readonly QueueClause[];
}[];

export type QueueKey = (typeof ORDER_QUEUES)[number]["key"];

/** Files « actives » affichées en priorité sur le tableau de bord. */
export const ACTIVE_QUEUES: readonly QueueKey[] = [
  "a-confirmer",
  "a-preparer",
  "pretes",
  "en-livraison",
  "a-encaisser",
  "incidents",
];

export function isQueueKey(value: unknown): value is QueueKey {
  return typeof value === "string" && ORDER_QUEUES.some((q) => q.key === value);
}

export function queueByKey(key: QueueKey) {
  const queue = ORDER_QUEUES.find((q) => q.key === key);
  if (!queue) throw new Error(`File inconnue : ${key}`);
  return queue;
}

export function matchesQueue(order: OrderAxes, key: QueueKey): boolean {
  return queueByKey(key).clauses.some((clause: QueueClause) =>
    (Object.entries(clause) as [Axis, readonly string[]][]).every(([axis, values]) =>
      values.includes(order[axis]),
    ),
  );
}

// ---------------------------------------------------------------------------
// Actions disponibles
// ---------------------------------------------------------------------------

const LABELS: Record<Axis, Record<string, string>> = {
  commercial: {
    confirmed: "Confirmer la commande",
    cancelled: "Annuler la commande",
    closed: "Clôturer",
    dispute: "Ouvrir une réclamation",
  },
  fulfillment: {
    preparing: "Commencer la préparation",
    unprepared: "Annuler la préparation",
    ready: "Marquer prête",
    shipped: "Remettre au livreur",
    delivered: "Confirmer la livraison",
    failed: "Signaler un échec de livraison",
    returning: "Ouvrir un retour",
    returned: "Retour reçu en boutique",
  },
  payment: {
    paid: "Enregistrer l'encaissement total",
    partial: "Enregistrer un paiement partiel",
    pending: "Paiement en attente",
    failed: "Signaler un paiement échoué",
    refunding: "Lancer un remboursement",
    refunded: "Remboursement effectué",
    partially_refunded: "Remboursement partiel effectué",
  },
};

/** Libellés contextuels : la même cible n'a pas le même sens selon l'état de départ. */
const CONTEXTUAL: Record<string, string> = {
  "fulfillment:ready>preparing": "Remettre en préparation",
  "fulfillment:failed>shipped": "Relancer la livraison",
  "commercial:dispute>confirmed": "Lever la réclamation",
  "commercial:dispute>closed": "Clôturer la réclamation",
  "payment:failed>pending": "Relancer le paiement",
};

const DANGER = new Set([
  "commercial:cancelled",
  "commercial:dispute",
  "fulfillment:failed",
  "fulfillment:returning",
  "fulfillment:unprepared",
  "payment:failed",
  "payment:refunding",
]);

/** Effet difficile à défaire (stock, encaissement, remboursement, clôture). */
const CONFIRM = new Set([
  "commercial:cancelled",
  "commercial:closed",
  "fulfillment:shipped",
  "fulfillment:delivered",
  "fulfillment:returned",
  "payment:paid",
  "payment:refunding",
  "payment:refunded",
  "payment:partially_refunded",
]);

/** Action « suivante » attendue pour faire avancer la commande (bouton principal). */
export function nextStep(order: OrderAxes): { axis: Axis; to: string } | null {
  const { commercial, fulfillment, payment } = order;
  if (commercial === "request") return { axis: "commercial", to: "confirmed" };
  if (commercial !== "confirmed") return null;
  if (fulfillment === "unprepared") return { axis: "fulfillment", to: "preparing" };
  if (fulfillment === "preparing") return { axis: "fulfillment", to: "ready" };
  if (fulfillment === "ready") return { axis: "fulfillment", to: "shipped" };
  if (fulfillment === "shipped") return { axis: "fulfillment", to: "delivered" };
  if (fulfillment === "delivered" && (payment === "unpaid" || payment === "partial")) {
    return { axis: "payment", to: "paid" };
  }
  if (fulfillment === "delivered" && payment === "paid")
    return { axis: "commercial", to: "closed" };
  return null;
}

/** Préconditions entre axes, reprises de `public.order_transition` (la base reste juge). */
function crossAxisAllowed(order: OrderAxes, axis: Axis, to: string): boolean {
  if (axis === "fulfillment") {
    const confirmed = order.commercial === "confirmed" || order.commercial === "dispute";
    const afterSale = order.commercial === "closed" && (to === "returning" || to === "returned");
    return confirmed || afterSale;
  }
  if (axis === "commercial" && to === "cancelled") {
    return ["unprepared", "preparing", "ready"].includes(order.fulfillment);
  }
  if (axis === "commercial" && to === "closed") {
    const resolved = ["delivered", "returned"].includes(order.fulfillment);
    const settled = order.payment !== "unpaid" || order.fulfillment === "returned";
    return (
      resolved &&
      settled &&
      ["paid", "refunded", "partially_refunded", "unpaid"].includes(order.payment)
    );
  }
  return true;
}

const REFUND_TARGETS = new Set(["refunding", "refunded", "partially_refunded"]);

/**
 * Pas d'encaissement sur une simple demande ni sur une commande annulée ; pour le paiement
 * à la livraison, l'argent n'est reçu qu'après la remise au livreur.
 */
function paymentRelevant(order: OrderAxes, paymentMethod: string | null): boolean {
  if (order.commercial === "request" || order.commercial === "cancelled") return false;
  if (paymentMethod === "cash_on_delivery" && order.payment === "unpaid") {
    return ["shipped", "delivered", "failed"].includes(order.fulfillment);
  }
  return true;
}

export function availableActions(
  order: OrderAxes,
  rules: readonly TransitionRule[],
  permissions: { manage: boolean; refund: boolean },
  paymentMethod: string | null = null,
): OrderAction[] {
  if (!permissions.manage) return [];
  const next = nextStep(order);
  const actions = rules
    .filter((rule) => rule.from === order[rule.axis])
    .filter((rule) => crossAxisAllowed(order, rule.axis, rule.to))
    .filter((rule) => rule.axis !== "payment" || paymentRelevant(order, paymentMethod))
    // Paiement à la livraison : pas d'état « en attente » (aucun prestataire ne confirme).
    .filter(
      (rule) =>
        !(paymentMethod === "cash_on_delivery" && rule.axis === "payment" && rule.to === "pending"),
    )
    .filter(
      (rule) => !(rule.axis === "payment" && REFUND_TARGETS.has(rule.to)) || permissions.refund,
    )
    .map((rule): OrderAction => {
      const key = `${rule.axis}:${rule.to}`;
      const isNext = next?.axis === rule.axis && next.to === rule.to;
      return {
        axis: rule.axis,
        to: rule.to,
        label:
          CONTEXTUAL[`${rule.axis}:${rule.from}>${rule.to}`] ??
          LABELS[rule.axis][rule.to] ??
          rule.to,
        tone: isNext ? "primary" : DANGER.has(key) ? "danger" : "neutral",
        requiresReason: rule.requiresReason,
        confirm: CONFIRM.has(key) || rule.requiresReason,
      };
    });
  const rank = (a: OrderAction) => (a.tone === "primary" ? 0 : a.tone === "neutral" ? 1 : 2);
  return actions.sort((a, b) => rank(a) - rank(b));
}

/** Libellés courts pour les pastilles d'état de la console. */
export const STAFF_STATUS_LABELS: Record<Axis, Record<string, string>> = {
  commercial: {
    request: "À confirmer",
    confirmed: "Confirmée",
    cancelled: "Annulée",
    closed: "Clôturée",
    dispute: "Réclamation",
  },
  fulfillment: {
    unprepared: "Non préparée",
    preparing: "En préparation",
    ready: "Prête",
    shipped: "En livraison",
    delivered: "Livrée",
    failed: "Échec de livraison",
    returning: "Retour en cours",
    returned: "Retournée",
  },
  payment: {
    unpaid: "Non payée",
    pending: "Paiement en attente",
    partial: "Paiement partiel",
    paid: "Payée",
    refunding: "Remboursement en cours",
    partially_refunded: "Remb. partiel",
    refunded: "Remboursée",
    failed: "Paiement échoué",
  },
};
