import { z } from "zod";

import type { Xof } from "@/lib/commerce/money";
import type { Availability, ProductImage } from "@/features/catalog/types";

export const MAX_LINE_QUANTITY = 20;
export const MAX_CART_LINES = 50;

/** Ligne envoyée par le navigateur : un identifiant et une quantité, JAMAIS un prix. */
export const cartLineInputSchema = z.object({
  variantId: z.uuid(),
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
});
export type CartLineInput = z.infer<typeof cartLineInputSchema>;

export const cartLinesSchema = z
  .array(cartLineInputSchema)
  .max(MAX_CART_LINES)
  .refine((lines) => new Set(lines.map((l) => l.variantId)).size === lines.length, {
    message: "Ligne en double.",
  });

/**
 * Ligne chiffrée côté serveur (prix relus en base sous le rôle anon).
 * `issue` : la ligne ne peut pas être commandée telle quelle.
 */
export interface QuotedLine {
  variantId: string;
  productSlug: string;
  productName: string;
  variantName: string | null;
  sku: string;
  options: Record<string, string>;
  unitPrice: Xof;
  quantity: number;
  lineTotal: Xof;
  image: ProductImage | null;
  availability: Availability;
  issue: "out_of_stock" | null;
}

export interface CartQuote {
  lines: QuotedLine[];
  /** Variantes retirées du catalogue (ou introuvables) depuis l'ajout au panier. */
  missing: string[];
  /** Somme des lignes commandables uniquement. */
  subtotal: Xof;
  itemCount: number;
  orderable: boolean;
}
