import { z } from "zod";

import { DOCUMENT_KINDS, type DocumentKind } from "@/features/documents/kinds";

export { DOCUMENT_KINDS, DOCUMENT_TITLES, type DocumentKind } from "@/features/documents/kinds";

/**
 * Contenu FIGÉ d'un document (colonne `order_documents.snapshot`, D-048). Le rendu ne lit
 * jamais la commande vivante : un document réimprimé est identique à l'original.
 * Le schéma valide le JSON lu en base avant tout rendu (champ inattendu → refus explicite).
 */

const text = z.string().nullable().optional();

export const documentSnapshotSchema = z.object({
  kind: z.enum(DOCUMENT_KINDS),
  order_number: z.string(),
  placed_at: z.string(),
  source: z.string(),
  contact: z.object({ name: z.string(), phone: z.string() }),
  delivery: z.object({
    fee_status: z.string(),
    zone: text,
    district: text,
    landmark: text,
    instructions: text,
    secondary_phone: text,
  }),
  customer_note: text,
  payment: z.object({ method: text, state: z.string(), verified_at: text }),
  lines: z.array(
    z.object({
      product: z.string(),
      variant: z.string(),
      sku: z.string(),
      quantity: z.number().int().positive(),
      unit_price_xof: z.number().int().nonnegative(),
      line_total_xof: z.number().int().nonnegative(),
    }),
  ),
  subtotal_xof: z.number().int().nonnegative(),
  delivery_fee_xof: z.number().int().nonnegative(),
  total_xof: z.number().int().nonnegative(),
  /** NULL tant que CIS-TECH n'a pas fourni et validé son identité légale. */
  legal_identity: z.unknown().nullable(),
  issued_by: z.string(),
  supersedes: z.string().nullable().optional(),
});

export type DocumentSnapshot = z.infer<typeof documentSnapshotSchema>;

export interface RenderableDocument {
  number: string;
  kind: DocumentKind;
  version: number;
  issuedAt: Date;
  isDemo: boolean;
  voided: { at: Date; reason: string } | null;
  snapshot: DocumentSnapshot;
}
