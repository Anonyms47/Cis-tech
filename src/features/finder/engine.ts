/**
 * CIS Finder — recommandations DÉTERMINISTES et explicables (spécification 04).
 * Aucune donnée inventée : les raisons citent uniquement le prix, la catégorie, la
 * disponibilité publique et les compatibilités déclarées par le vendeur.
 */
import { formatXof, toXof, type Xof } from "@/lib/commerce/money";
import type { ProductCard } from "@/features/catalog/types";

export const NEEDS = [
  {
    slug: "audio",
    universe: "audio",
    label: "Écouter",
    hint: "Écouteurs, casques",
    askDevice: false,
  },
  {
    slug: "energie",
    universe: "energie",
    label: "Recharger",
    hint: "Batteries, chargeurs, câbles",
    askDevice: false,
  },
  {
    slug: "eclairage",
    universe: "eclairage",
    label: "Éclairer et filmer",
    hint: "Lampes selfie, LED",
    askDevice: false,
  },
  {
    slug: "coques",
    universe: "coques",
    label: "Protéger",
    hint: "Coques iPhone et AirPods",
    askDevice: true,
  },
  {
    slug: "accessoires",
    universe: "accessoires",
    label: "Équiper",
    hint: "Trépieds, supports, montres…",
    askDevice: false,
  },
] as const;
export type NeedSlug = (typeof NEEDS)[number]["slug"];

export const PRIORITIES = [
  { slug: "prix", label: "Le petit prix", hint: "Le moins cher qui répond au besoin" },
  { slug: "equilibre", label: "L'équilibre", hint: "Au milieu de la gamme de prix" },
  { slug: "haut-de-gamme", label: "Le haut de gamme", hint: "Le haut de la gamme dans ton budget" },
] as const;
export type PrioritySlug = (typeof PRIORITIES)[number]["slug"];

export interface FinderAnswers {
  need: NeedSlug;
  /** Budget maximal en F CFA ; null = sans limite. */
  budget: Xof | null;
  priority: PrioritySlug;
  /** Appareil choisi (nom lisible) : les candidats sont déjà filtrés par compatibilité. */
  deviceName?: string | undefined;
}

export interface Recommendation {
  product: ProductCard;
  reasons: string[];
}

export interface FinderResult {
  picks: Recommendation[];
  /** Options hors budget : affichées seulement si le client l'accepte explicitement. */
  overBudget: Recommendation[];
  candidateCount: number;
}

const MAX_PICKS = 3;

function isOrderable(product: ProductCard): boolean {
  return product.availability.state !== "out_of_stock";
}

/** Ordonne selon la priorité, de façon stable (prix puis nom). */
function rank(products: ProductCard[], priority: PrioritySlug): ProductCard[] {
  const byPrice = [...products].sort(
    (a, b) => a.priceMin - b.priceMin || a.name.localeCompare(b.name, "fr"),
  );
  if (priority === "prix") return byPrice;
  if (priority === "haut-de-gamme") return byPrice.reverse();
  // Équilibre : du plus proche du prix médian au plus éloigné.
  const median = byPrice[Math.floor((byPrice.length - 1) / 2)]?.priceMin ?? 0;
  return [...byPrice].sort(
    (a, b) =>
      Math.abs(a.priceMin - median) - Math.abs(b.priceMin - median) ||
      a.priceMin - b.priceMin ||
      a.name.localeCompare(b.name, "fr"),
  );
}

/** Préfère des catégories différentes parmi les 3 choix, sans écarter le classement. */
function diversify(ranked: ProductCard[]): ProductCard[] {
  const picked: ProductCard[] = [];
  const seen = new Set<string | null>();
  for (const product of ranked) {
    if (picked.length === MAX_PICKS) break;
    if (!seen.has(product.categorySlug)) {
      picked.push(product);
      seen.add(product.categorySlug);
    }
  }
  for (const product of ranked) {
    if (picked.length === MAX_PICKS) break;
    if (!picked.includes(product)) picked.push(product);
  }
  return picked;
}

function reasonsFor(
  product: ProductCard,
  answers: FinderAnswers,
  position: number,
  pool: ProductCard[],
): string[] {
  const reasons: string[] = [];
  const price =
    product.priceMin === product.priceMax
      ? formatXof(product.priceMin)
      : `à partir de ${formatXof(product.priceMin)}`;
  if (answers.budget === null) reasons.push(`Prix : ${price}.`);
  else if (product.priceMin <= answers.budget)
    reasons.push(`Dans ton budget de ${formatXof(answers.budget)} : ${price}.`);
  else reasons.push(`Au-dessus de ton budget de ${formatXof(answers.budget)} : ${price}.`);

  const prices = pool.map((p) => p.priceMin);
  if (position === 0 && answers.priority === "prix" && product.priceMin === Math.min(...prices))
    reasons.push("Le prix le plus bas de la sélection.");
  if (
    position === 0 &&
    answers.priority === "haut-de-gamme" &&
    product.priceMin === Math.max(...prices)
  )
    reasons.push("Le haut de la gamme de prix dans ton budget.");
  if (product.categoryName) reasons.push(`Catégorie : ${product.categoryName}.`);
  if (answers.deviceName)
    reasons.push(
      `Proposé pour ${answers.deviceName} sur le site officiel (déclaration du vendeur).`,
    );
  if (product.variantCount > 1) reasons.push(`${product.variantCount} variantes au choix.`);
  if (product.availability.state === "unknown") reasons.push("Disponibilité à confirmer.");
  return reasons;
}

export function recommend(
  candidates: readonly ProductCard[],
  answers: FinderAnswers,
): FinderResult {
  // Un produit fictif créé dans la console de démonstration n'est jamais recommandé (D-049).
  const orderable = candidates.filter((p) => isOrderable(p) && !p.isDemo);
  const inBudget =
    answers.budget === null
      ? orderable
      : orderable.filter((p) => p.priceMin <= (answers.budget ?? 0));
  const above =
    answers.budget === null ? [] : orderable.filter((p) => p.priceMin > (answers.budget ?? 0));

  const picks = diversify(rank(inBudget, answers.priority));
  const overBudget =
    picks.length < MAX_PICKS
      ? [...above]
          .sort((a, b) => a.priceMin - b.priceMin || a.name.localeCompare(b.name, "fr"))
          .slice(0, MAX_PICKS - picks.length)
      : [];
  return {
    picks: picks.map((product, i) => ({
      product,
      reasons: reasonsFor(product, answers, i, inBudget),
    })),
    overBudget: overBudget.map((product, i) => ({
      product,
      reasons: reasonsFor(product, answers, i + MAX_PICKS, above),
    })),
    candidateCount: orderable.length,
  };
}

/** Paliers de budget tirés des prix RÉELS des candidats (tiers), arrondis au millier. */
export function budgetPresets(candidates: readonly ProductCard[]): Xof[] {
  const prices = [...new Set(candidates.filter(isOrderable).map((p) => p.priceMin))].sort(
    (a, b) => a - b,
  );
  if (prices.length === 0) return [];
  const pick = (ratio: number) =>
    prices[Math.min(prices.length - 1, Math.floor(ratio * (prices.length - 1)))] ?? 0;
  const roundUp = (value: number) => Math.ceil(value / 1000) * 1000;
  const presets = [pick(1 / 3), pick(2 / 3)].map(roundUp).filter((v) => v > 0);
  return [...new Set(presets)].filter((v) => v < (prices.at(-1) ?? 0)).map(toXof);
}
