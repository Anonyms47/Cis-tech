import { formatXofNumber, type Xof } from "@/lib/commerce/money";

import { renderTemplate } from "./templates";

const PAYMENT_LABELS: Record<string, string> = {
  cash_on_delivery: "Paiement à la livraison",
  wave: "Wave",
  orange_money: "Orange Money",
};

export interface OrderMessageInput {
  orderNumber: string;
  lines: { productName: string; variantName: string; quantity: number; lineTotal: Xof }[];
  subtotal: Xof;
  deliveryFee: Xof;
  deliveryFeeStatus: "known" | "free" | "to_confirm" | "not_applicable";
  total: Xof;
  paymentMethod: string | null;
  firstName?: string | undefined;
  district?: string | null | undefined;
}

/**
 * Message « Commande panier » (IN-06) prérempli pour WhatsApp. La commande est déjà
 * enregistrée avec sa référence : le message ne crée rien et n'engage pas la vente.
 */
export function buildOrderMessage(order: OrderMessageInput): string {
  const items = order.lines
    .map((line) => {
      const variant =
        line.variantName && line.variantName !== "Standard" ? ` (${line.variantName})` : "";
      return `• ${line.quantity} × ${line.productName}${variant} : ${formatXofNumber(line.lineTotal)} F CFA`;
    })
    .join("\n");
  const fee =
    order.deliveryFeeStatus === "known"
      ? `${formatXofNumber(order.deliveryFee)} F CFA`
      : order.deliveryFeeStatus === "free"
        ? "offerte"
        : "à confirmer";
  return renderTemplate("IN-06", {
    reference_commande: order.orderNumber,
    liste_des_articles: items,
    sous_total: formatXofNumber(order.subtotal),
    frais_livraison: fee,
    total: formatXofNumber(order.total),
    mode_paiement: PAYMENT_LABELS[order.paymentMethod ?? ""] ?? "à définir",
    nom_client: order.firstName,
    quartier: order.district ?? undefined,
  });
}
