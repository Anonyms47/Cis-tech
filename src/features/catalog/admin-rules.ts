import { z } from "zod";

/**
 * Règles partagées (client + serveur) de la gestion du catalogue (AD-02, D-049).
 * Le serveur et la base revérifient tout : ces schémas servent à refuser tôt et à
 * afficher des erreurs par champ.
 */

export const PRODUCT_STATUSES = ["draft", "active", "archived"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const PRODUCT_STATUS_LABELS: Record<ProductStatus, string> = {
  draft: "Brouillon",
  active: "Publié",
  archived: "Archivé",
};

/** Filtres de la liste (paramètre `statut`), « tous » hors archivés. */
export const CATALOG_FILTERS = ["tous", "publies", "brouillons", "archives"] as const;
export type CatalogFilter = (typeof CATALOG_FILTERS)[number];

export const CATALOG_FILTER_LABELS: Record<CatalogFilter, string> = {
  tous: "En cours",
  publies: "Publiés",
  brouillons: "Brouillons",
  archives: "Archivés",
};

export function parseCatalogFilter(value: string | undefined): CatalogFilter {
  return (CATALOG_FILTERS as readonly string[]).includes(value ?? "")
    ? (value as CatalogFilter)
    : "tous";
}

/**
 * Montant saisi en F CFA (« 12 500 », « 12500 », « 12 500 FCFA ») → entier, sinon null.
 * Point et virgule sont refusés : « 12.5 » ne doit jamais devenir 125 F CFA.
 */
export function parseXofInput(value: string): number | null {
  const compact = value.replace(/[\s\u00a0\u202f]/g, "").replace(/f?cfa$/i, "");
  if (!/^\d{1,10}$/.test(compact)) return null;
  const amount = Number.parseInt(compact, 10);
  return Number.isSafeInteger(amount) ? amount : null;
}

const xofField = (label: string) =>
  z
    .string()
    .trim()
    .transform((value, ctx) => {
      const amount = parseXofInput(value);
      if (amount === null || amount <= 0) {
        ctx.addIssue({ code: "custom", message: `${label} : montant entier en F CFA.` });
        return z.NEVER;
      }
      return amount;
    });

const optionalXofField = (label: string) =>
  z
    .string()
    .trim()
    .transform((value, ctx) => {
      if (value === "") return null;
      const amount = parseXofInput(value);
      if (amount === null || amount <= 0) {
        ctx.addIssue({ code: "custom", message: `${label} : montant entier en F CFA.` });
        return z.NEVER;
      }
      return amount;
    });

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au plus.`)
    .transform((value) => (value === "" ? null : value));

const SKU = /^[A-Z0-9][A-Z0-9._-]{1,63}$/;

const skuField = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .refine((value) => value === "" || SKU.test(value), {
    message: "Lettres, chiffres, point, tiret ou souligné (2 à 64 caractères).",
  })
  .transform((value) => (value === "" ? null : value));

const categoryField = z
  .string()
  .trim()
  .refine((value) => value === "" || z.uuid().safeParse(value).success, {
    message: "Catégorie invalide.",
  })
  .transform((value) => (value === "" ? null : value));

const warrantyField = z
  .string()
  .trim()
  .refine((value) => value === "" || (/^\d{1,3}$/.test(value) && Number(value) <= 120), {
    message: "Nombre de mois entre 0 et 120, ou vide si inconnu.",
  })
  .transform((value) => (value === "" ? null : Number(value)));

export const productInfoSchema = z.object({
  name: z.string().trim().min(1, "Le nom est obligatoire.").max(200, "200 caractères au plus."),
  categoryId: categoryField,
  shortDescription: optionalText(400),
  description: optionalText(8000),
  warrantyMonths: warrantyField,
});
export type ProductInfoInput = z.input<typeof productInfoSchema>;
export type ProductInfo = z.output<typeof productInfoSchema>;

export const productCreateSchema = productInfoSchema.extend({
  variantName: optionalText(120),
  price: xofField("Prix"),
  sku: skuField,
});
export type ProductCreateInput = z.input<typeof productCreateSchema>;

export const variantSchema = z
  .object({
    name: optionalText(120),
    price: xofField("Prix"),
    compareAt: optionalXofField("Prix barré"),
    sku: skuField,
    status: z.enum(["active", "archived"]),
  })
  .refine((v) => v.compareAt === null || v.compareAt > v.price, {
    path: ["compareAt"],
    message: "Le prix barré doit être réel et supérieur au prix (pas de fausse promotion).",
  });
export type VariantInput = z.input<typeof variantSchema>;

export const costSchema = z.object({ cost: optionalXofField("Coût") });

/** Marge d'une variante : null tant que le coût est inconnu. Entiers, jamais de flottant stocké. */
export function variantMargin(
  price: number,
  cost: number | null,
): { amount: number; percent: number } | null {
  if (cost === null || price <= 0) return null;
  const amount = price - cost;
  return { amount, percent: Math.round((amount * 1000) / price) / 10 };
}

/** Points à vérifier avant publication (la base refuse les deux premiers). */
export function publicationChecklist(input: {
  hasCategory: boolean;
  activeVariants: number;
  imageCount: number;
  hasDescription: boolean;
}): { key: string; label: string; ok: boolean; blocking: boolean }[] {
  return [
    {
      key: "category",
      label: "Une catégorie",
      ok: input.hasCategory,
      blocking: true,
    },
    {
      key: "variant",
      label: "Au moins une variante active avec un prix",
      ok: input.activeVariants > 0,
      blocking: true,
    },
    {
      key: "image",
      label: "Au moins une photo (recommandé)",
      ok: input.imageCount > 0,
      blocking: false,
    },
    {
      key: "description",
      label: "Une description (recommandé)",
      ok: input.hasDescription,
      blocking: false,
    },
  ];
}
