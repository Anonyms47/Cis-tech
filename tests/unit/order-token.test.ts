import { describe, expect, it } from "vitest";

import {
  isWellFormedOrderToken,
  signOrderToken,
  verifyOrderToken,
} from "@/lib/security/order-token";

const SECRET = "s".repeat(40);
const OTHER = "o".repeat(40);
const ORDER = "6f1c0a2e-6a55-4d0e-9d0f-6a1c1b2a3c4d";

describe("jeton de suivi de commande", () => {
  it("est déterministe, opaque et bien formé", () => {
    const token = signOrderToken(SECRET, ORDER);
    expect(token).toBe(signOrderToken(SECRET, ORDER));
    expect(isWellFormedOrderToken(token)).toBe(true);
    expect(token).not.toContain(ORDER);
  });

  it("n'est valable que pour sa commande et son secret", () => {
    const token = signOrderToken(SECRET, ORDER);
    expect(verifyOrderToken(SECRET, ORDER, token)).toBe(true);
    expect(verifyOrderToken(OTHER, ORDER, token)).toBe(false);
    expect(verifyOrderToken(SECRET, ORDER.replace("6f", "7f"), token)).toBe(false);
  });

  it("refuse les jetons altérés ou mal formés", () => {
    const token = signOrderToken(SECRET, ORDER);
    const flipped = (token[0] === "A" ? "B" : "A") + token.slice(1);
    expect(verifyOrderToken(SECRET, ORDER, flipped)).toBe(false);
    expect(verifyOrderToken(SECRET, ORDER, "")).toBe(false);
    expect(verifyOrderToken(SECRET, ORDER, `${token}=`)).toBe(false);
    expect(verifyOrderToken(SECRET, ORDER, "<script>")).toBe(false);
  });

  it("refuse un secret trop court", () => {
    expect(() => signOrderToken("court", ORDER)).toThrow();
  });
});
