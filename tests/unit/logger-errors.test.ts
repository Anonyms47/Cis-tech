import { describe, expect, it, vi } from "vitest";

import { AppError, toPublicError } from "@/lib/errors";
import { logger, redact } from "@/lib/logger";

describe("journalisation", () => {
  it("expurge les clés sensibles à toute profondeur", () => {
    const result = redact({
      orderId: "ord_1",
      customer: { email: "a@b.sn", phone: "+221771234567", adresse: "Dakar" },
      headers: { authorization: "Bearer x", cookie: "s=1" },
      list: [{ password: "p" }],
      SUPABASE_SECRET_KEY: "sb_secret_x",
    });
    const text = JSON.stringify(result);
    for (const leaked of [
      "a@b.sn",
      "+221771234567",
      "Dakar",
      "Bearer x",
      "s=1",
      "sb_secret_x",
      '"p"',
    ]) {
      expect(text).not.toContain(leaked);
    }
    expect(text).toContain("ord_1");
  });

  it("écrit des lignes JSON sans données sensibles", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    logger.error("échec", { token: "abc", step: "checkout" });
    const line = JSON.parse(String(spy.mock.calls[0]?.[0]));
    expect(line).toMatchObject({
      level: "error",
      message: "échec",
      context: { token: "[expurgé]", step: "checkout" },
    });
  });
});

describe("erreurs publiques", () => {
  it("ne divulgue jamais le message interne", () => {
    const pub = toPublicError(new AppError("FORBIDDEN", "user 42 tried order 99"));
    expect(pub).toEqual({
      code: "FORBIDDEN",
      message: "Vous n'avez pas accès à cette ressource.",
      status: 403,
    });
  });

  it("transforme une erreur inconnue en erreur interne générique", () => {
    const pub = toPublicError(new Error("SQL syntax near 'orders'"));
    expect(pub.status).toBe(500);
    expect(pub.message).not.toMatch(/SQL/);
  });
});
