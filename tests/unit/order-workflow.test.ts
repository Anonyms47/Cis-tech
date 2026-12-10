import { describe, expect, it } from "vitest";

import {
  availableActions,
  isQueueKey,
  matchesQueue,
  nextStep,
  ORDER_QUEUES,
  type TransitionRule,
} from "@/features/orders/workflow";

// Copie des règles de `order_transition_rules` (migration 20261210090300).
const RULES: TransitionRule[] = (
  [
    ["commercial", "closed", "dispute", true],
    ["commercial", "confirmed", "cancelled", true],
    ["commercial", "confirmed", "closed", false],
    ["commercial", "confirmed", "dispute", true],
    ["commercial", "dispute", "closed", true],
    ["commercial", "dispute", "confirmed", true],
    ["commercial", "request", "cancelled", true],
    ["commercial", "request", "confirmed", false],
    ["fulfillment", "delivered", "returning", true],
    ["fulfillment", "failed", "returned", true],
    ["fulfillment", "failed", "shipped", false],
    ["fulfillment", "preparing", "ready", false],
    ["fulfillment", "preparing", "unprepared", true],
    ["fulfillment", "ready", "preparing", true],
    ["fulfillment", "ready", "shipped", false],
    ["fulfillment", "returning", "returned", false],
    ["fulfillment", "shipped", "delivered", false],
    ["fulfillment", "shipped", "failed", true],
    ["fulfillment", "unprepared", "preparing", false],
    ["payment", "paid", "refunding", true],
    ["payment", "unpaid", "paid", false],
    ["payment", "unpaid", "partial", false],
    ["payment", "unpaid", "pending", false],
  ] as const
).map(([axis, from, to, requiresReason]) => ({ axis, from, to, requiresReason }));

const all = { manage: true, refund: true };

describe("flux de commande côté équipe", () => {
  it("une demande propose d'abord la confirmation, puis l'annulation (motif)", () => {
    const actions = availableActions(
      { commercial: "request", fulfillment: "unprepared", payment: "unpaid" },
      RULES,
      all,
    );
    expect(actions[0]).toMatchObject({ to: "confirmed", tone: "primary", requiresReason: false });
    expect(actions.find((a) => a.to === "cancelled")).toMatchObject({
      tone: "danger",
      requiresReason: true,
      confirm: true,
    });
    // La préparation exige une commande confirmée : jamais proposée sur une demande.
    expect(actions.some((a) => a.axis === "fulfillment")).toBe(false);
  });

  it("une commande expédiée ne peut plus être annulée", () => {
    const actions = availableActions(
      { commercial: "confirmed", fulfillment: "shipped", payment: "unpaid" },
      RULES,
      all,
    );
    expect(actions.some((a) => a.to === "cancelled")).toBe(false);
    expect(actions[0]).toMatchObject({ axis: "fulfillment", to: "delivered", tone: "primary" });
  });

  it("clôture proposée seulement une fois livrée et payée", () => {
    const unpaid = { commercial: "confirmed", fulfillment: "delivered", payment: "unpaid" };
    expect(availableActions(unpaid, RULES, all).some((a) => a.to === "closed")).toBe(false);
    expect(nextStep(unpaid)).toEqual({ axis: "payment", to: "paid" });
    const paid = { ...unpaid, payment: "paid" };
    expect(availableActions(paid, RULES, all)[0]).toMatchObject({ to: "closed", tone: "primary" });
  });

  it("sans orders.manage : aucune action ; sans payments.refund : pas de remboursement", () => {
    const paid = { commercial: "confirmed", fulfillment: "delivered", payment: "paid" };
    expect(availableActions(paid, RULES, { manage: false, refund: true })).toEqual([]);
    const actions = availableActions(paid, RULES, { manage: true, refund: false });
    expect(actions.some((a) => a.to === "refunding")).toBe(false);
    expect(availableActions(paid, RULES, all).some((a) => a.to === "refunding")).toBe(true);
  });

  it("paiement à la livraison : aucun encaissement avant la remise au livreur", () => {
    const pay = (order: { commercial: string; fulfillment: string; payment: string }) =>
      availableActions(order, RULES, all, "cash_on_delivery").filter((a) => a.axis === "payment");
    expect(pay({ commercial: "request", fulfillment: "unprepared", payment: "unpaid" })).toEqual(
      [],
    );
    expect(pay({ commercial: "confirmed", fulfillment: "preparing", payment: "unpaid" })).toEqual(
      [],
    );
    const shipped = pay({ commercial: "confirmed", fulfillment: "shipped", payment: "unpaid" });
    expect(shipped.map((a) => a.to).sort()).toEqual(["paid", "partial"]);
  });

  it("libellé contextuel selon l'état de départ", () => {
    const actions = availableActions(
      { commercial: "confirmed", fulfillment: "ready", payment: "unpaid" },
      RULES,
      all,
    );
    expect(actions.find((a) => a.to === "preparing")?.label).toBe("Remettre en préparation");
  });

  it("files de travail : chaque état actif appartient à une file et une seule", () => {
    expect(isQueueKey("a-confirmer")).toBe(true);
    expect(isQueueKey("inconnue")).toBe(false);
    const samples = [
      { commercial: "request", fulfillment: "unprepared", payment: "unpaid" },
      { commercial: "confirmed", fulfillment: "preparing", payment: "unpaid" },
      { commercial: "confirmed", fulfillment: "ready", payment: "unpaid" },
      { commercial: "confirmed", fulfillment: "shipped", payment: "unpaid" },
      { commercial: "confirmed", fulfillment: "delivered", payment: "paid" },
      { commercial: "confirmed", fulfillment: "failed", payment: "unpaid" },
      { commercial: "closed", fulfillment: "delivered", payment: "paid" },
      { commercial: "cancelled", fulfillment: "unprepared", payment: "unpaid" },
    ];
    for (const sample of samples) {
      const owners = ORDER_QUEUES.filter((q) => matchesQueue(sample, q.key)).map((q) => q.key);
      expect(owners, JSON.stringify(sample)).toHaveLength(1);
    }
  });
});
