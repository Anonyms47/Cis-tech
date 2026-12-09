import { describe, expect, it } from "vitest";

import {
  addXof,
  formatXof,
  lineTotal,
  MAX_XOF_AMOUNT,
  MoneyError,
  subtotal,
  toXof,
} from "@/lib/commerce/money";

/** Normalise les espaces insécables (U+00A0, U+202F) produites par ICU. */
const plain = (value: string) => value.replace(/[  ]/g, " ");

describe("montants XOF", () => {
  it("formate en F CFA, sans décimales, avec séparateurs de milliers", () => {
    expect(plain(formatXof(toXof(12500)))).toBe("12 500 F CFA");
    expect(plain(formatXof(toXof(1_250_000)))).toBe("1 250 000 F CFA");
    expect(plain(formatXof(toXof(0)))).toBe("0 F CFA");
  });

  it("utilise des espaces insécables (pas de retour à la ligne dans un prix)", () => {
    expect(formatXof(toXof(12500))).not.toMatch(/ /);
  });

  it("refuse les montants non entiers, négatifs ou hors limites", () => {
    expect(() => toXof(10.5)).toThrow(MoneyError);
    expect(() => toXof(0.1 + 0.2)).toThrow(MoneyError);
    expect(() => toXof(-1)).toThrow(MoneyError);
    expect(() => toXof(Number.NaN)).toThrow(MoneyError);
    expect(() => toXof(MAX_XOF_AMOUNT + 1)).toThrow(MoneyError);
  });

  it("calcule les totaux de ligne et sous-totaux en entiers exacts", () => {
    expect(lineTotal(toXof(4990), 3)).toBe(14970);
    expect(
      subtotal([
        { unitPrice: toXof(12500), quantity: 2 },
        { unitPrice: toXof(3000), quantity: 1 },
      ]),
    ).toBe(28000);
    expect(addXof()).toBe(0);
  });

  it("refuse les quantités invalides (manipulation de quantité)", () => {
    for (const quantity of [0, -1, 1.5, Number.POSITIVE_INFINITY]) {
      expect(() => lineTotal(toXof(1000), quantity)).toThrow(MoneyError);
    }
  });

  it("détecte un dépassement du plafond lors d'un total", () => {
    expect(() => lineTotal(toXof(MAX_XOF_AMOUNT), 2)).toThrow(MoneyError);
  });
});
