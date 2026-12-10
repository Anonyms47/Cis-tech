import { z } from "zod";

import { cartLinesSchema } from "@/features/cart/types";

/**
 * Modes de paiement PROPOSÉS au client. Wave et Orange Money existent dans le schéma de
 * base mais restent fermés tant que les comptes marchands ne sont pas confirmés
 * (aucune fausse intégration). En démonstration, le paiement à la livraison est simulé.
 */
export const PAYMENT_METHODS = [
  { value: "cash_on_delivery", label: "Paiement à la livraison" },
] as const;
export type PaymentMethodValue = (typeof PAYMENT_METHODS)[number]["value"];

const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === "" ? undefined : value))
    .optional();

/**
 * Formulaire de commande invitée. Le navigateur n'envoie AUCUN prix : seulement les
 * identifiants, quantités, coordonnées et le sous-total affiché (pour détecter un
 * changement de prix entre l'affichage et la validation).
 */
export const checkoutSchema = z.object({
  idempotencyKey: z.uuid(),
  lines: cartLinesSchema.min(1, "Ton panier est vide."),
  expectedSubtotal: z.number().int().min(0).max(1_000_000_000),
  contact: z.object({
    name: trimmed(2, 120),
    phone: trimmed(6, 25),
    email: z
      .string()
      .trim()
      .max(160)
      .transform((value) => (value === "" ? undefined : value))
      .pipe(z.email().optional())
      .optional(),
  }),
  delivery: z.object({
    zoneId: z.uuid(),
    district: trimmed(2, 120),
    landmark: trimmed(3, 250),
    instructions: optionalText(500),
    secondaryPhone: optionalText(25),
    /**
     * Position facultative, partagée seulement sur action explicite du client
     * (consentement). Arrondie à ~1 m ; bornée au Sénégal.
     */
    gps: z
      .object({
        lat: z.number().min(12).max(17),
        lng: z.number().min(-18).max(-11),
        accuracy: z.number().int().min(0).max(10_000),
      })
      .optional(),
  }),
  paymentMethod: z.enum(PAYMENT_METHODS.map((m) => m.value)),
  note: optionalText(500),
  /** « direct » : achat immédiat, le panier n'est pas touché. */
  mode: z.enum(["cart", "direct"]),
});
export type CheckoutInput = z.input<typeof checkoutSchema>;
export type CheckoutData = z.output<typeof checkoutSchema>;

export type CheckoutFieldErrors = Partial<Record<string, string>>;

export type PlaceOrderResult =
  | { ok: true; orderNumber: string; token: string; replayed: boolean }
  | {
      ok: false;
      reason:
        | "validation"
        | "price_changed"
        | "unavailable"
        | "zone_unavailable"
        | "payload_changed"
        | "rate_limited"
        | "restricted"
        | "error";
      message: string;
      fieldErrors?: CheckoutFieldErrors;
    };
