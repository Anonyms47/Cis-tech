/**
 * Politique du mode démonstration — logique PURE, testée unitairement.
 * Toute opération ayant un effet réel (commande, paiement, notification) DOIT passer
 * par `assertRealOperationAllowed` côté serveur. Un bouton masqué n'est pas une sécurité.
 */
import type { Env } from "@/config/env.schema";
import { isCisTechPublicNumber } from "@/config/business";
import { AppError } from "@/lib/errors";

export type RealOperation = "orders" | "payments" | "notifications";

const FLAG_BY_OPERATION = {
  orders: "ENABLE_REAL_ORDERS",
  payments: "ENABLE_REAL_PAYMENTS",
  notifications: "ENABLE_REAL_NOTIFICATIONS",
} as const satisfies Record<RealOperation, keyof Env>;

type DemoPolicyEnv = Pick<
  Env,
  "DEMO_MODE" | "ENABLE_REAL_ORDERS" | "ENABLE_REAL_PAYMENTS" | "ENABLE_REAL_NOTIFICATIONS"
>;

export function isRealOperationAllowed(env: DemoPolicyEnv, operation: RealOperation): boolean {
  if (env.DEMO_MODE) return false;
  return env[FLAG_BY_OPERATION[operation]];
}

export function assertRealOperationAllowed(env: DemoPolicyEnv, operation: RealOperation): void {
  if (!isRealOperationAllowed(env, operation)) {
    throw new AppError("DEMO_RESTRICTED", `Opération réelle « ${operation} » refusée.`);
  }
}

/**
 * Numéro WhatsApp destinataire des commandes assistées.
 * En démonstration : uniquement le numéro de test interne (DEMO_WHATSAPP_NUMBER),
 * JAMAIS le numéro de CIS-TECH, même s'il est présent dans les paramètres.
 */
export function resolveOrderWhatsAppNumber(
  env: Pick<Env, "DEMO_MODE" | "DEMO_WHATSAPP_NUMBER" | "ENABLE_REAL_ORDERS">,
  configuredBusinessNumber: string | null,
): string | null {
  if (env.DEMO_MODE) {
    const testNumber = env.DEMO_WHATSAPP_NUMBER ?? null;
    // Double verrou : même si la configuration était contournée, jamais un numéro de CIS-TECH.
    return testNumber && !isCisTechPublicNumber(testNumber) ? testNumber : null;
  }
  if (!env.ENABLE_REAL_ORDERS) return null;
  return configuredBusinessNumber;
}
