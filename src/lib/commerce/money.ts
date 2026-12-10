/**
 * Montants en francs CFA (XOF).
 *
 * Règle : un montant est TOUJOURS un entier de francs CFA (le XOF n'a pas de subdivision
 * en usage). Aucun calcul financier en virgule flottante. Côté base de données : `bigint`.
 * Les montants faisant foi sont calculés côté serveur / base ; ce module sert au formatage
 * et aux contrôles de cohérence.
 */
import { LOCALE } from "@/config/locale";

declare const xofBrand: unique symbol;
/** Entier de francs CFA, validé. */
export type Xof = number & { readonly [xofBrand]: true };

export class MoneyError extends Error {
  override name = "MoneyError";
}

/** Plafond de sécurité d'un montant unitaire ou total (1 milliard F CFA). */
export const MAX_XOF_AMOUNT = 1_000_000_000;

export function toXof(value: number): Xof {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError("Un montant XOF doit être un entier.");
  }
  if (value < 0) throw new MoneyError("Un montant XOF ne peut pas être négatif.");
  if (value > MAX_XOF_AMOUNT) throw new MoneyError("Montant XOF hors limites.");
  return value as Xof;
}

export function addXof(...amounts: Xof[]): Xof {
  return toXof(amounts.reduce<number>((sum, amount) => sum + amount, 0));
}

/** Total d'une ligne : prix unitaire × quantité (quantité entière strictement positive). */
export function lineTotal(unitPrice: Xof, quantity: number): Xof {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new MoneyError("La quantité doit être un entier strictement positif.");
  }
  return toXof(unitPrice * quantity);
}

export interface PricedLine {
  unitPrice: Xof;
  quantity: number;
}

export function subtotal(lines: readonly PricedLine[]): Xof {
  return addXof(...lines.map((line) => lineTotal(line.unitPrice, line.quantity)));
}

const currencyFormatter = new Intl.NumberFormat(LOCALE.intlLocale, {
  style: "currency",
  currency: LOCALE.currency,
  minimumFractionDigits: LOCALE.currencyFractionDigits,
  maximumFractionDigits: LOCALE.currencyFractionDigits,
});

/** Formate un montant : « 12 500 F CFA » (espaces fines insécables, conformes à ICU). */
export function formatXof(amount: Xof): string {
  return currencyFormatter.format(amount);
}

const numberFormatter = new Intl.NumberFormat(LOCALE.intlLocale, {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** Montant sans devise (« 12 500 »), pour les modèles qui écrivent déjà « F CFA ». */
export function formatXofNumber(amount: Xof): string {
  return numberFormatter.format(amount);
}
