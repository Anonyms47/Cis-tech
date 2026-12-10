import "server-only";

import { createHash } from "node:crypto";

import { getServerEnv } from "@/config/env.server";
import { logger } from "@/lib/logger";
import { normalizeSenegalPhone } from "@/lib/locale/phone";
import { signOrderToken } from "@/lib/security/order-token";
import { asService, withActor } from "@/server/db/client";
import { requireRealOperation } from "@/server/demo/guard";

import {
  checkoutSchema,
  type CheckoutData,
  type CheckoutFieldErrors,
  type PlaceOrderResult,
} from "../schema";

const PHONE_MESSAGES = {
  empty: "Indique ton numéro de téléphone.",
  invalid: "Ce numéro n'est pas valide.",
  foreign: "Indique un numéro sénégalais (+221).",
  unsupported_type: "Indique un numéro de mobile.",
} as const;

const FIELD_MESSAGES: Record<string, string> = {
  "contact.name": "Indique ton nom (2 caractères minimum).",
  "contact.email": "Cette adresse e-mail n'est pas valide.",
  "delivery.zoneId": "Choisis une zone de livraison.",
  "delivery.district": "Indique ton quartier.",
  "delivery.landmark": "Indique un point de repère pour le livreur.",
  lines: "Ton panier est vide ou invalide.",
};

/** Objet JSON trié par clés, pour une empreinte stable du contenu de la commande. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function payloadHash(payload: unknown): string {
  return createHash("sha256").update(canonical(payload)).digest("hex");
}

type Validated =
  | { ok: true; data: CheckoutData; phone: string; secondaryPhone: string | undefined }
  | { ok: false; fieldErrors: CheckoutFieldErrors };

/** Validation faisant foi (Zod + numéros sénégalais via libphonenumber). */
export function validateCheckout(input: unknown): Validated {
  const parsed = checkoutSchema.safeParse(input);
  const fieldErrors: CheckoutFieldErrors = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] === "lines" ? "lines" : issue.path.join(".");
      fieldErrors[key] ??= FIELD_MESSAGES[key] ?? "Valeur invalide.";
    }
  }
  const raw = (input ?? {}) as {
    contact?: { phone?: unknown };
    delivery?: { secondaryPhone?: unknown };
  };
  const phoneResult = normalizeSenegalPhone(String(raw.contact?.phone ?? ""));
  if (!phoneResult.ok) fieldErrors["contact.phone"] = PHONE_MESSAGES[phoneResult.reason];
  else if (phoneResult.phone.type !== "mobile")
    fieldErrors["contact.phone"] = PHONE_MESSAGES.unsupported_type;

  let secondaryPhone: string | undefined;
  const secondaryRaw = String(raw.delivery?.secondaryPhone ?? "").trim();
  if (secondaryRaw !== "") {
    const secondary = normalizeSenegalPhone(secondaryRaw);
    if (secondary.ok) secondaryPhone = secondary.phone.e164;
    else fieldErrors["delivery.secondaryPhone"] = PHONE_MESSAGES[secondary.reason];
  }

  if (!parsed.success || !phoneResult.ok || Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors };
  }
  return { ok: true, data: parsed.data, phone: phoneResult.phone.e164, secondaryPhone };
}

type PgError = { code?: string; hint?: string };

const REFUSALS: Record<string, Extract<PlaceOrderResult, { ok: false }>> = {
  price_changed: {
    ok: false,
    reason: "price_changed",
    message: "Un prix a changé depuis l'affichage. Vérifie le nouveau total avant de confirmer.",
  },
  variant_unavailable: {
    ok: false,
    reason: "unavailable",
    message: "Un article n'est plus disponible. Mets à jour ton panier.",
  },
  zone_unavailable: {
    ok: false,
    reason: "zone_unavailable",
    message: "Cette zone de livraison n'est plus proposée. Choisis-en une autre.",
  },
  payload_changed: {
    ok: false,
    reason: "payload_changed",
    message: "Ta commande a changé depuis le premier envoi. Vérifie-la puis confirme à nouveau.",
  },
};

/**
 * Création d'une commande invitée. Le moteur `private.place_order` (service_role) relit
 * prix, noms et zone en base, refuse tout écart et rejoue une commande déjà créée pour la
 * même clé d'idempotence. Hors démonstration, l'opération réelle doit être autorisée.
 */
export async function placeGuestOrder(input: unknown): Promise<PlaceOrderResult> {
  const env = getServerEnv();
  if (!env.DEMO_MODE) requireRealOperation("orders");
  const secret = env.ORDER_TOKEN_SECRET;
  if (!secret) {
    return { ok: false, reason: "error", message: "La commande est momentanément indisponible." };
  }

  const validated = validateCheckout(input);
  if (!validated.ok) {
    return {
      ok: false,
      reason: "validation",
      message: "Certaines informations sont à corriger.",
      fieldErrors: validated.fieldErrors,
    };
  }
  const { data } = validated;
  const payload = {
    lines: data.lines.map((line) => ({ variant_id: line.variantId, quantity: line.quantity })),
    contact: { name: data.contact.name, phone: validated.phone, email: data.contact.email },
    delivery: {
      zone_id: data.delivery.zoneId,
      district: data.delivery.district,
      landmark: data.delivery.landmark,
      instructions: data.delivery.instructions,
      secondary_phone: validated.secondaryPhone,
      gps: data.delivery.gps && {
        lat: Math.round(data.delivery.gps.lat * 1e5) / 1e5,
        lng: Math.round(data.delivery.gps.lng * 1e5) / 1e5,
        accuracy_m: data.delivery.gps.accuracy,
      },
    },
    payment_method: data.paymentMethod,
    expected_subtotal_xof: data.expectedSubtotal,
    channel: "web",
    source: "storefront",
    note: data.note,
  };
  const hash = payloadHash(payload);

  try {
    const result = await withActor(asService, async (tx) => {
      const [row] = await tx<
        { result: { order_id: string; order_number: string; replayed: boolean } }[]
      >`
        select private.place_order(${tx.json(JSON.parse(JSON.stringify(payload)))}, ${data.idempotencyKey},
                                   ${hash}, ${env.DEMO_MODE}) as result`;
      if (!row) throw new Error("place_order sans résultat");
      return row.result;
    });
    logger.info("order.placed", { replayed: result.replayed, demo: env.DEMO_MODE });
    return {
      ok: true,
      orderNumber: result.order_number,
      token: signOrderToken(secret, result.order_id),
      replayed: result.replayed,
    };
  } catch (error) {
    const pg = error as PgError;
    const refusal = pg.code === "P0001" && pg.hint ? REFUSALS[pg.hint] : undefined;
    if (refusal) return refusal;
    logger.error("order.failed", { code: pg.code ?? "unknown" });
    return {
      ok: false,
      reason: "error",
      message: "La commande n'a pas pu être enregistrée. Réessaie.",
    };
  }
}
