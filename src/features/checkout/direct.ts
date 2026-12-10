import { MAX_LINE_QUANTITY, type CartLineInput } from "@/features/cart/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * « Acheter maintenant » : `?direct=<variantId>:<quantité>`. La commande porte sur ce seul
 * article ; le panier existant n'est ni lu ni modifié. Valeur invalide → null.
 */
export function parseDirectParam(value: unknown): CartLineInput | null {
  if (typeof value !== "string" || value.length > 64) return null;
  const parts = value.split(":");
  if (parts.length > 2) return null;
  const [variantId = "", rawQuantity = "1"] = parts;
  if (!UUID.test(variantId) || !/^\d{1,2}$/.test(rawQuantity)) return null;
  const quantity = Number(rawQuantity);
  if (quantity < 1 || quantity > MAX_LINE_QUANTITY) return null;
  return { variantId: variantId.toLowerCase(), quantity };
}
