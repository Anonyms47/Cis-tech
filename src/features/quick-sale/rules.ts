import { z } from "zod";

import { normalizeSenegalPhone } from "@/lib/locale/phone";

/**
 * Vente rapide (AD-03) : règles partagées client / serveur. Le serveur et la base
 * revérifient tout : prix relus en base, stock réservé ou décrémenté par le moteur.
 */

export const QUICK_SALE_CHANNELS = [
  { value: "physical", label: "Boutique physique" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "phone", label: "Téléphone" },
  { value: "instagram", label: "Instagram" },
  { value: "tiktok", label: "TikTok" },
  { value: "web", label: "Site web" },
  { value: "other", label: "Autre" },
] as const;

/**
 * Modes de paiement saisis par l'équipe : l'encaissement est CONSTATÉ par l'agent
 * (espèces reçues, transfert Wave ou Orange Money vu sur le téléphone de la boutique).
 * Aucune intégration de paiement n'est appelée.
 */
export const QUICK_SALE_PAYMENTS = [
  { value: "cash", label: "Espèces" },
  { value: "wave", label: "Wave (transfert reçu)" },
  { value: "orange_money", label: "Orange Money (transfert reçu)" },
  { value: "bank_transfer", label: "Virement" },
  { value: "cash_on_delivery", label: "Paiement à la livraison" },
] as const;

export const QUICK_SALE_HANDOVERS = [
  { value: "immediate", label: "Remise immédiate", hint: "Le client repart avec l'article." },
  { value: "delivery", label: "À livrer", hint: "La commande rejoint la file « À préparer »." },
] as const;

type Values<T extends readonly { value: string }[]> = T[number]["value"];
export type QuickSaleChannel = Values<typeof QUICK_SALE_CHANNELS>;
export type QuickSalePayment = Values<typeof QUICK_SALE_PAYMENTS>;
export type QuickSaleHandover = Values<typeof QUICK_SALE_HANDOVERS>;

const values = <T extends readonly { value: string }[]>(list: T) =>
  list.map((item) => item.value) as [Values<T>, ...Values<T>[]];

export const MAX_QUICK_SALE_LINES = 20;

export const quickSaleSchema = z
  .object({
    lines: z
      .array(z.object({ variantId: z.uuid(), quantity: z.number().int().min(1).max(20) }))
      .min(1, "Ajoutez au moins un article.")
      .max(MAX_QUICK_SALE_LINES)
      .refine((lines) => new Set(lines.map((l) => l.variantId)).size === lines.length, {
        message: "Article en double.",
      }),
    expectedSubtotal: z.number().int().min(0),
    channel: z.enum(values(QUICK_SALE_CHANNELS)),
    payment: z.enum(values(QUICK_SALE_PAYMENTS)),
    handover: z.enum(values(QUICK_SALE_HANDOVERS)),
    paid: z.boolean(),
    contactName: z.string().trim().min(2, "Nom du client requis (2 caractères au moins).").max(120),
    contactPhone: z.string().trim().min(1, "Téléphone du client requis."),
    zoneId: z.uuid().nullable(),
    district: z.string().trim().max(120).optional().default(""),
    note: z.string().trim().max(1000).optional().default(""),
    idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{16,120}$/),
  })
  .superRefine((data, ctx) => {
    const phone = normalizeSenegalPhone(data.contactPhone);
    if (!phone.ok) {
      ctx.addIssue({
        code: "custom",
        path: ["contactPhone"],
        message: "Numéro sénégalais invalide (ex. 77 000 00 00).",
      });
    }
    if (data.handover === "delivery" && !data.zoneId) {
      ctx.addIssue({
        code: "custom",
        path: ["zoneId"],
        message: "Choisissez la zone de livraison.",
      });
    }
    if (data.handover === "immediate") {
      if (data.payment === "cash_on_delivery") {
        ctx.addIssue({
          code: "custom",
          path: ["payment"],
          message: "Une remise immédiate se règle sur place.",
        });
      }
      if (!data.paid) {
        ctx.addIssue({
          code: "custom",
          path: ["paid"],
          message: "Une remise immédiate suppose un paiement reçu.",
        });
      }
    } else if (data.paid && data.payment === "cash_on_delivery") {
      ctx.addIssue({
        code: "custom",
        path: ["paid"],
        message: "Un paiement à la livraison n'est pas encore encaissé.",
      });
    }
  });

export type QuickSaleInput = z.input<typeof quickSaleSchema>;
export type QuickSaleData = z.output<typeof quickSaleSchema>;

/** Le paiement est forcément reçu en remise immédiate, jamais en paiement à la livraison. */
export function paidIsForced(
  handover: QuickSaleHandover,
  payment: QuickSalePayment,
): boolean | null {
  if (handover === "immediate") return true;
  if (payment === "cash_on_delivery") return false;
  return null;
}
