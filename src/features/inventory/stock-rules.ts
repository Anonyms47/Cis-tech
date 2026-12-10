import { z } from "zod";

/** Filtres de la vue stock. */
export const STOCK_FILTERS = [
  { key: "tous", label: "Tout" },
  { key: "ruptures", label: "Ruptures" },
  { key: "faible", label: "Stock faible" },
  { key: "reserve", label: "Réservé" },
  { key: "quarantaine", label: "Quarantaine" },
] as const;
export type StockFilter = (typeof STOCK_FILTERS)[number]["key"];

export function parseStockFilter(value: unknown): StockFilter {
  return STOCK_FILTERS.some((f) => f.key === value) ? (value as StockFilter) : "tous";
}

/** Mouvements manuels autorisés (les autres appartiennent au moteur de commande). */
export const STOCK_REASONS = [
  { key: "purchase_receipt", label: "Réception fournisseur", direction: "in" },
  { key: "correction", label: "Correction d'inventaire", direction: "both" },
  { key: "adjustment", label: "Ajustement", direction: "both" },
  { key: "damage", label: "Casse ou perte", direction: "out" },
] as const;
export type StockReason = (typeof STOCK_REASONS)[number]["key"];

/** Libellés de tous les motifs du journal (y compris ceux du moteur). */
export const MOVEMENT_LABELS: Record<string, string> = {
  initial: "Stock initial",
  purchase_receipt: "Réception fournisseur",
  sale: "Vente",
  customer_return: "Retour client",
  adjustment: "Ajustement",
  damage: "Casse ou perte",
  correction: "Correction d'inventaire",
  reservation: "Réservation (commande confirmée)",
  release: "Libération (commande annulée)",
  shipment: "Remise au livreur",
  delivery: "Livraison confirmée",
  delivery_failed: "Échec de livraison",
  return_inspected: "Retour contrôlé",
  quarantine: "Mise en quarantaine",
  physical_sale: "Vente en boutique",
};

export const adjustStockSchema = z
  .object({
    variantId: z.uuid(),
    direction: z.enum(["in", "out"]),
    quantity: z.coerce.number().int().min(1).max(10_000),
    reason: z.enum(["purchase_receipt", "correction", "adjustment", "damage"]),
    note: z.string().trim().min(3, "Précisez le motif (3 caractères minimum).").max(500),
    idempotencyKey: z.string().min(16).max(200),
  })
  .superRefine((value, ctx) => {
    const reason = STOCK_REASONS.find((r) => r.key === value.reason);
    if (reason && reason.direction !== "both" && reason.direction !== value.direction) {
      ctx.addIssue({
        code: "custom",
        path: ["direction"],
        message:
          reason.direction === "in"
            ? "Une réception ajoute du stock."
            : "Une casse ou une perte retire du stock.",
      });
    }
  });

export type AdjustStockInput = z.infer<typeof adjustStockSchema>;

export function signedDelta(input: Pick<AdjustStockInput, "direction" | "quantity">): number {
  return input.direction === "in" ? input.quantity : -input.quantity;
}
