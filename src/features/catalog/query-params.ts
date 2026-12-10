import { z } from "zod";

import { SORT_OPTIONS, type CatalogQuery } from "./types";

/**
 * Paramètres d'URL de la boutique (filtres partageables). Toute valeur invalide est
 * ignorée plutôt que de provoquer une erreur : l'URL vient de l'utilisateur.
 */
const slug = z.string().regex(/^[a-z0-9-]{1,80}$/);
const amount = z.coerce.number().int().min(0).max(10_000_000);
const sortValues = SORT_OPTIONS.map((o) => o.value) as [string, ...string[]];

type RawParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const pick = <T>(schema: z.ZodType<T>, value: string | undefined): T | undefined => {
  if (value === undefined || value === "") return undefined;
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
};

export function parseCatalogParams(params: RawParams): CatalogQuery {
  const q = first(params.q)?.trim().slice(0, 80);
  let minPrice = pick(amount, first(params.min));
  let maxPrice = pick(amount, first(params.max));
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    [minPrice, maxPrice] = [maxPrice, minPrice];
  }
  return {
    q: q ? q : undefined,
    universe: pick(slug, first(params.univers)),
    category: pick(slug, first(params.categorie)),
    minPrice,
    maxPrice,
    sort: pick(z.enum(sortValues), first(params.tri)) as CatalogQuery["sort"],
    page: pick(z.coerce.number().int().min(1).max(500), first(params.page)) ?? 1,
  };
}

/** Construit l'URL de la boutique pour un état de filtres (valeurs vides omises). */
export function catalogHref(query: CatalogQuery, overrides: Partial<CatalogQuery> = {}): string {
  const merged = { ...query, ...overrides };
  const search = new URLSearchParams();
  if (merged.q) search.set("q", merged.q);
  if (merged.universe) search.set("univers", merged.universe);
  if (merged.category) search.set("categorie", merged.category);
  if (merged.minPrice !== undefined) search.set("min", String(merged.minPrice));
  if (merged.maxPrice !== undefined) search.set("max", String(merged.maxPrice));
  if (merged.sort) search.set("tri", merged.sort);
  if (merged.page && merged.page > 1) search.set("page", String(merged.page));
  const qs = search.toString();
  return qs ? `/boutique?${qs}` : "/boutique";
}
