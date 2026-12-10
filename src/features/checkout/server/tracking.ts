import "server-only";

import { getServerEnv } from "@/config/env.server";
import { toXof, type Xof } from "@/lib/commerce/money";
import { isWellFormedOrderToken, verifyOrderToken } from "@/lib/security/order-token";
import { asService, withActor } from "@/server/db/client";

export const ORDER_NUMBER_PATTERN = /^CT-\d{4}-\d{6}$/;

export interface TrackedOrder {
  orderNumber: string;
  placedAt: Date;
  isDemo: boolean;
  commercial: string;
  fulfillment: string;
  payment: string;
  paymentMethod: string | null;
  /** Prénom seul : le lien de suivi peut être partagé, il n'expose pas l'identité complète. */
  firstName: string;
  /** Téléphone masqué (« •• •• •• 45 67 »). */
  maskedPhone: string;
  zoneName: string | null;
  district: string | null;
  lines: {
    productName: string;
    variantName: string;
    quantity: number;
    unitPrice: Xof;
    lineTotal: Xof;
  }[];
  subtotal: Xof;
  deliveryFee: Xof;
  deliveryFeeStatus: "known" | "free" | "to_confirm" | "not_applicable";
  total: Xof;
  events: { axis: string; value: string; at: Date }[];
}

export function maskPhone(e164: string): string {
  const digits = e164.replace(/\D/g, "");
  const tail = digits.slice(-4);
  return `•• ••• ${tail.slice(0, 2)} ${tail.slice(2)}`;
}

/**
 * Lecture d'une commande pour le suivi sans compte. Exige la référence ET le jeton HMAC
 * (comparaison en temps constant). Une référence inconnue et un jeton faux donnent la même
 * réponse (null) : pas d'énumération des références.
 */
export async function getTrackedOrder(
  orderNumber: string,
  token: string,
): Promise<TrackedOrder | null> {
  const secret = getServerEnv().ORDER_TOKEN_SECRET;
  if (!secret || !ORDER_NUMBER_PATTERN.test(orderNumber) || !isWellFormedOrderToken(token)) {
    return null;
  }
  return withActor(asService, async (tx) => {
    const [order] = await tx<
      {
        id: string;
        order_number: string;
        placed_at: Date;
        is_demo: boolean;
        commercial_status: string;
        fulfillment_status: string;
        payment_state: string;
        payment_method: string | null;
        contact_name: string;
        contact_phone: string;
        delivery_zone_name: string | null;
        district: string | null;
        subtotal_xof: number;
        delivery_fee_xof: number;
        delivery_fee_status: TrackedOrder["deliveryFeeStatus"];
        total_xof: number;
      }[]
    >`
      select id, order_number, placed_at, is_demo, commercial_status, fulfillment_status,
             payment_state, payment_method, contact_name, contact_phone, delivery_zone_name,
             delivery_address ->> 'district' as district, subtotal_xof, delivery_fee_xof,
             delivery_fee_status, total_xof
        from public.orders where order_number = ${orderNumber}`;
    if (!order || !verifyOrderToken(secret, order.id, token)) return null;

    const items = await tx<
      {
        product_name: string;
        variant_name: string;
        quantity: number;
        unit_price_xof: number;
        line_total_xof: number;
      }[]
    >`
      select product_name, variant_name, quantity, unit_price_xof, line_total_xof
        from public.order_items where order_id = ${order.id} order by created_at, product_name, id`;
    // Historique public : axes et valeurs seulement (les motifs restent internes).
    const events = await tx<{ axis: string; to_value: string; created_at: Date }[]>`
      select axis, to_value, created_at from public.order_events
       where order_id = ${order.id} and axis <> 'note' order by id`;

    return {
      orderNumber: order.order_number,
      placedAt: order.placed_at,
      isDemo: order.is_demo,
      commercial: order.commercial_status,
      fulfillment: order.fulfillment_status,
      payment: order.payment_state,
      paymentMethod: order.payment_method,
      firstName: order.contact_name.split(/\s+/)[0] ?? "",
      maskedPhone: maskPhone(order.contact_phone),
      zoneName: order.delivery_zone_name,
      district: order.district,
      lines: items.map((item) => ({
        productName: item.product_name,
        variantName: item.variant_name,
        quantity: item.quantity,
        unitPrice: toXof(item.unit_price_xof),
        lineTotal: toXof(item.line_total_xof),
      })),
      subtotal: toXof(order.subtotal_xof),
      deliveryFee: toXof(order.delivery_fee_xof),
      deliveryFeeStatus: order.delivery_fee_status,
      total: toXof(order.total_xof),
      events: events.map((event) => ({
        axis: event.axis,
        value: event.to_value,
        at: event.created_at,
      })),
    };
  });
}
