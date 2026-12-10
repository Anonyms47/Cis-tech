import { describe, expect, it } from "vitest";

import { isCisTechPublicNumber } from "@/config/business";
import { AppError } from "@/lib/errors";
import { buildWhatsAppLink } from "@/lib/whatsapp/link";
import {
  assertRealOperationAllowed,
  isRealOperationAllowed,
  resolveOrderWhatsAppNumber,
} from "@/server/demo/policy";
import { makeEnv, TEST_RATE_LIMIT_STORE as STORE } from "@tests/support/env";

const OFFICIAL = "+221770000000"; // valeur fictive représentant un numéro d'entreprise

describe("politique du mode démonstration (serveur)", () => {
  it("bloque toutes les opérations réelles en démonstration", () => {
    const env = makeEnv();
    for (const op of ["orders", "payments", "notifications"] as const) {
      expect(isRealOperationAllowed(env, op)).toBe(false);
      expect(() => assertRealOperationAllowed(env, op)).toThrow(AppError);
    }
  });

  it("bloque même si un drapeau a été forcé en mémoire alors que DEMO_MODE est actif", () => {
    const tampered = { ...makeEnv(), ENABLE_REAL_ORDERS: true };
    expect(isRealOperationAllowed(tampered, "orders")).toBe(false);
  });

  it("n'autorise une opération réelle que hors démo ET avec son drapeau explicite", () => {
    const env = makeEnv({ DEMO_MODE: "false", ENABLE_REAL_ORDERS: "true", ...STORE });
    expect(isRealOperationAllowed(env, "orders")).toBe(true);
    expect(isRealOperationAllowed(env, "payments")).toBe(false);
  });

  it("l'erreur levée est une restriction de démonstration (403)", () => {
    try {
      assertRealOperationAllowed(makeEnv(), "payments");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("DEMO_RESTRICTED");
      expect((error as AppError).status).toBe(403);
    }
  });
});

describe("WhatsApp en démonstration", () => {
  it("n'utilise JAMAIS le numéro de l'entreprise en démonstration", () => {
    expect(resolveOrderWhatsAppNumber(makeEnv(), OFFICIAL)).toBeNull();
    const env = makeEnv({ DEMO_WHATSAPP_NUMBER: "+221780000001" });
    expect(resolveOrderWhatsAppNumber(env, OFFICIAL)).toBe("+221780000001");
  });

  it("hors démo, exige l'activation explicite des commandes réelles", () => {
    expect(resolveOrderWhatsAppNumber(makeEnv({ DEMO_MODE: "false" }), OFFICIAL)).toBeNull();
    const live = makeEnv({ DEMO_MODE: "false", ENABLE_REAL_ORDERS: "true", ...STORE });
    expect(resolveOrderWhatsAppNumber(live, OFFICIAL)).toBe(OFFICIAL);
  });

  it("construit un lien wa.me encodé et refuse un numéro invalide", () => {
    expect(buildWhatsAppLink("+221780000001", "Bonjour & merci")).toBe(
      "https://wa.me/221780000001?text=Bonjour%20%26%20merci",
    );
    expect(() => buildWhatsAppLink("abc", "x")).toThrow();
  });
});

describe("numéros publics de CIS-TECH", () => {
  it("ne sont jamais utilisés comme destinataire en démonstration", () => {
    for (const number of ["+221764448100", "+221776252837"]) {
      const env = { ...makeEnv(), DEMO_WHATSAPP_NUMBER: number };
      expect(resolveOrderWhatsAppNumber(env, number)).toBeNull();
    }
  });

  it("sont refusés comme numéro de test dans la configuration", () => {
    expect(() => makeEnv({ DEMO_WHATSAPP_NUMBER: "+221776252837" })).toThrow(
      /numéro public de CIS-TECH/,
    );
  });

  it("sont reconnus quel que soit le format", () => {
    for (const value of ["+221 76 444 81 00", "0022176 444 8100", "77 625 28 37", "76131803"]) {
      expect(isCisTechPublicNumber(value)).toBe(true);
    }
    expect(isCisTechPublicNumber("+221780000001")).toBe(false);
  });
});
