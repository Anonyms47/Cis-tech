import type { ProductVariant } from "./types";

/**
 * Axes d'options d'un produit (ex. couleur, modèle), déduits des variantes réelles.
 * Seules les combinaisons existantes sont proposées ; aucune n'est extrapolée.
 */
export interface OptionAxis {
  key: string;
  label: string;
  values: string[];
}

const LABELS: Record<string, string> = { couleur: "Couleur", modele: "Modèle" };

export function optionAxes(variants: readonly ProductVariant[]): OptionAxis[] {
  const keys: string[] = [];
  for (const v of variants)
    for (const k of Object.keys(v.options)) if (!keys.includes(k)) keys.push(k);
  return keys
    .map((key) => ({
      key,
      label: LABELS[key] ?? key.charAt(0).toUpperCase() + key.slice(1),
      values: [
        ...new Set(variants.map((v) => v.options[key]).filter((x): x is string => Boolean(x))),
      ],
    }))
    .filter((axis) => axis.values.length > 1);
}

/** Variante correspondant exactement à une sélection d'options, sinon undefined. */
export function findVariant(
  variants: readonly ProductVariant[],
  selection: Readonly<Record<string, string>>,
): ProductVariant | undefined {
  return variants.find((v) =>
    Object.entries(selection).every(([key, value]) => v.options[key] === value),
  );
}

/** La valeur `value` de l'axe `key` existe-t-elle avec le reste de la sélection ? */
export function isCombinationAvailable(
  variants: readonly ProductVariant[],
  selection: Readonly<Record<string, string>>,
  key: string,
  value: string,
): boolean {
  return Boolean(findVariant(variants, { ...selection, [key]: value }));
}
