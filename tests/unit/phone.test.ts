import { describe, expect, it } from "vitest";

import { isSenegalMobile, normalizeSenegalPhone } from "@/lib/locale/phone";

describe("téléphones sénégalais", () => {
  it.each([
    ["77 123 45 67", "+221771234567"],
    ["771234567", "+221771234567"],
    ["+221 77 123 45 67", "+221771234567"],
    ["00221771234567", "+221771234567"],
    ["+221-78-123-45-67", "+221781234567"],
  ])("normalise %s en E.164", (input, e164) => {
    const result = normalizeSenegalPhone(input);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.phone.e164).toBe(e164);
      expect(result.phone.type).toBe("mobile");
    }
  });

  it("formate l'affichage national", () => {
    const result = normalizeSenegalPhone("+221771234567");
    expect(result.ok && result.phone.national).toBe("77 123 45 67");
  });

  it("reconnaît une ligne fixe (33…)", () => {
    const result = normalizeSenegalPhone("33 821 00 00");
    expect(result.ok && result.phone.type).toBe("fixed");
    expect(isSenegalMobile("33 821 00 00")).toBe(false);
  });

  it("rejette les entrées vides, invalides ou étrangères", () => {
    expect(normalizeSenegalPhone("  ")).toEqual({ ok: false, reason: "empty" });
    expect(normalizeSenegalPhone("12")).toEqual({ ok: false, reason: "invalid" });
    expect(normalizeSenegalPhone("77 123")).toEqual({ ok: false, reason: "invalid" });
    expect(normalizeSenegalPhone("+33 6 12 34 56 78")).toEqual({ ok: false, reason: "foreign" });
    expect(normalizeSenegalPhone("<script>")).toEqual({ ok: false, reason: "invalid" });
  });
});
