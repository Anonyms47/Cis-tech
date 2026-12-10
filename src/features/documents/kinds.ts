/** Types de documents de commande (D-048) : partagés entre serveur et interface. */
export const DOCUMENT_KINDS = ["preparation", "delivery_note", "receipt"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const DOCUMENT_TITLES: Record<DocumentKind, string> = {
  preparation: "Bon de préparation",
  delivery_note: "Bon de livraison",
  receipt: "Reçu de paiement",
};
