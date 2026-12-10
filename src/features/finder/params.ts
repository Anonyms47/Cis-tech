import { MAX_XOF_AMOUNT, toXof, type Xof } from "@/lib/commerce/money";

import { NEEDS, PRIORITIES, type NeedSlug, type PrioritySlug } from "./engine";

export interface FinderParams {
  need?: NeedSlug | undefined;
  /** Slug d'appareil, « autre » si non listé ; undefined si non demandé. */
  device?: string | undefined;
  /** null : sans limite ; undefined : pas encore répondu. */
  budget?: Xof | null | undefined;
  priority?: PrioritySlug | undefined;
  showOverBudget?: boolean | undefined;
}

type Raw = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined;

/** Lecture tolérante de l'URL : toute valeur invalide est ignorée (étape redemandée). */
export function parseFinderParams(raw: Raw): FinderParams {
  const need = NEEDS.find((n) => n.slug === one(raw.besoin))?.slug;
  const deviceRaw = one(raw.appareil);
  const device = deviceRaw && /^[a-z0-9-]{1,60}$/.test(deviceRaw) ? deviceRaw : undefined;
  const budgetRaw = one(raw.budget)?.replace(/[\s  ]/g, "");
  let budget: Xof | null | undefined;
  if (budgetRaw === "libre") budget = null;
  else if (budgetRaw && /^\d{3,10}$/.test(budgetRaw)) {
    const value = Number(budgetRaw);
    if (value >= 500 && value <= MAX_XOF_AMOUNT) budget = toXof(value);
  }
  const priority = PRIORITIES.find((p) => p.slug === one(raw.priorite))?.slug;
  return { need, device, budget, priority, showOverBudget: one(raw.horsbudget) === "1" };
}

export function finderHref(params: FinderParams): string {
  const search = new URLSearchParams();
  if (params.need) search.set("besoin", params.need);
  if (params.device) search.set("appareil", params.device);
  if (params.budget !== undefined)
    search.set("budget", params.budget === null ? "libre" : String(params.budget));
  if (params.priority) search.set("priorite", params.priority);
  if (params.showOverBudget) search.set("horsbudget", "1");
  const qs = search.toString();
  return qs ? `/finder?${qs}` : "/finder";
}
