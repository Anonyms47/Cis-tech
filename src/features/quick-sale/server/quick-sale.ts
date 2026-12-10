import "server-only";

import { toXof, type Xof } from "@/lib/commerce/money";
import { normalizeSenegalPhone } from "@/lib/locale/phone";
import { asUser, withActor } from "@/server/db/client";

import type { QuickSaleData } from "../rules";

export interface SellableVariant {
  variantId: string;
  productName: string;
  variantName: string;
  sku: string;
  price: Xof;
  /** null : l'agent n'a pas `inventory.read` ou aucun stock n'est enregistré. */
  available: number | null;
  isDemo: boolean;
}

/**
 * Articles vendables (produit et variante actifs). Lecture sous l'identité de l'agent :
 * le stock n'apparaît que s'il a `inventory.read` (RLS).
 */
export async function searchSellableVariants(
  userId: string,
  query: string,
): Promise<SellableVariant[]> {
  const q = query.trim().slice(0, 80);
  if (q.length < 2) return [];
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return withActor(asUser(userId), async (tx) => {
    const rows = await tx<
      {
        variant_id: string;
        product_name: string;
        variant_name: string;
        sku: string;
        price_xof: number;
        available: number | null;
        is_demo: boolean;
      }[]
    >`
      select v.id as variant_id, p.name as product_name, v.name as variant_name, v.sku,
             v.price_xof, il.available, p.is_demo
        from public.product_variants v
        join public.products p on p.id = v.product_id
        left join public.inventory_levels il on il.variant_id = v.id
       where v.status = 'active' and p.status = 'active'
         and (v.sku ilike ${like} or p.name ilike ${like} or v.name ilike ${like})
       order by (upper(v.sku) = upper(${q})) desc, p.name, v.position nulls last, v.name
       limit 12`;
    return rows.map((row) => ({
      variantId: row.variant_id,
      productName: row.product_name,
      variantName: row.variant_name,
      sku: row.sku,
      price: toXof(row.price_xof),
      available: row.available,
      isDemo: row.is_demo,
    }));
  });
}

export type QuickSaleOutcome =
  | { ok: true; orderNumber: string; replayed: boolean; isDemo: boolean }
  | { ok: false; reason: string; message: string };

const REFUSALS: Record<string, string> = {
  insufficient_stock: "Stock disponible insuffisant pour au moins un article.",
  variant_unavailable: "Un article n'est plus en vente. Retirez-le puis validez à nouveau.",
  price_changed: "Un prix a changé depuis la saisie. Vérifiez le total puis validez à nouveau.",
  zone_unavailable: "Cette zone de livraison n'est plus proposée.",
  payload_changed: "La vente a été modifiée après un premier envoi. Validez à nouveau.",
  payment_required: "Le mode de paiement ne correspond pas au mode de remise.",
};

/**
 * Enregistre une vente rapide par `public.quick_sale` sous l'identité de l'agent : même
 * moteur que la boutique, chaque étape journalisée à son nom, tout ou rien.
 */
export async function createQuickSale(
  userId: string,
  data: QuickSaleData,
): Promise<QuickSaleOutcome> {
  const phone = normalizeSenegalPhone(data.contactPhone);
  if (!phone.ok) return { ok: false, reason: "validation", message: "Téléphone invalide." };
  const payload = {
    lines: data.lines.map((line) => ({ variant_id: line.variantId, quantity: line.quantity })),
    contact: { name: data.contactName, phone: phone.phone.e164 },
    delivery:
      data.handover === "delivery"
        ? { zone_id: data.zoneId ?? "", district: data.district || undefined }
        : {},
    payment_method: data.payment,
    channel: data.channel,
    expected_subtotal_xof: data.expectedSubtotal,
    note: data.note,
  };
  try {
    const [row] = await withActor(
      asUser(userId),
      (tx) => tx<{ result: { order_number: string; replayed: boolean; is_demo: boolean } }[]>`
        select public.quick_sale(${tx.json(JSON.parse(JSON.stringify(payload)))}, ${data.idempotencyKey},
                                 ${data.handover}, ${data.paid}) as result`,
    );
    if (!row) throw new Error("quick_sale sans résultat");
    return {
      ok: true,
      orderNumber: row.result.order_number,
      replayed: row.result.replayed,
      isDemo: row.result.is_demo,
    };
  } catch (error) {
    const { code, hint } = error as { code?: string; hint?: string };
    if (code === "42501") {
      return {
        ok: false,
        reason: "not_allowed",
        message: "Vous n'avez pas le droit d'enregistrer une vente.",
      };
    }
    if (hint && REFUSALS[hint]) return { ok: false, reason: hint, message: REFUSALS[hint] };
    throw error;
  }
}
