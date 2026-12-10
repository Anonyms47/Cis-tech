import "server-only";

import { asUser, withActor } from "@/server/db/client";
import {
  documentSnapshotSchema,
  type DocumentKind,
  type RenderableDocument,
} from "@/server/documents/snapshot";

/**
 * Documents de commande (AD-05, D-048). Lectures sous l'IDENTITÉ de l'agent (RLS :
 * `orders.read`) ; émission et annulation uniquement par les fonctions SQL contrôlées.
 */

export const DOCUMENT_NUMBER_PATTERN = /^(BP|BL|RC)-\d{4}-\d{6}$/;

export interface OrderDocumentRow {
  id: string;
  kind: DocumentKind;
  number: string;
  version: number;
  issuedAt: Date;
  issuedBy: string;
  voided: { at: Date; reason: string } | null;
  /** Remplacé par une version plus récente (la commande a changé depuis). */
  superseded: boolean;
}

type RawDocument = {
  id: string;
  kind: DocumentKind;
  number: string;
  version: number;
  issued_at: Date;
  snapshot: unknown;
  is_demo: boolean;
  voided_at: Date | null;
  void_reason: string | null;
};

function voidedOf(raw: Pick<RawDocument, "voided_at" | "void_reason">) {
  return raw.voided_at ? { at: raw.voided_at, reason: raw.void_reason ?? "" } : null;
}

export async function listOrderDocuments(
  userId: string,
  orderId: string,
): Promise<OrderDocumentRow[]> {
  return withActor(asUser(userId), async (tx) => {
    const rows = await tx<(RawDocument & { superseded: boolean; issued_by_name: string })[]>`
      select d.id, d.kind, d.number, d.version, d.issued_at, d.voided_at, d.void_reason,
             d.snapshot ->> 'issued_by' as issued_by_name,
             exists (select 1 from public.order_documents n where n.supersedes_id = d.id) as superseded
      from public.order_documents d
      where d.order_id = ${orderId}::uuid
      order by d.issued_at desc, d.number desc`;
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      number: r.number,
      version: r.version,
      issuedAt: r.issued_at,
      issuedBy: r.issued_by_name,
      voided: voidedOf(r),
      superseded: r.superseded,
    }));
  });
}

/** Document prêt au rendu, ou null si absent / non autorisé (RLS). */
export async function getRenderableDocument(
  userId: string,
  number: string,
): Promise<RenderableDocument | null> {
  if (!DOCUMENT_NUMBER_PATTERN.test(number)) return null;
  return withActor(asUser(userId), async (tx) => {
    const [row] = await tx<RawDocument[]>`
      select id, kind, number, version, issued_at, snapshot, is_demo, voided_at, void_reason
      from public.order_documents where number = ${number}`;
    if (!row) return null;
    return {
      number: row.number,
      kind: row.kind,
      version: row.version,
      issuedAt: row.issued_at,
      isDemo: row.is_demo,
      voided: voidedOf(row),
      snapshot: documentSnapshotSchema.parse(row.snapshot),
    };
  });
}

export type DocumentOutcome =
  { ok: true; number: string; created: boolean } | { ok: false; message: string };

const HINTS: Record<string, string> = {
  document_not_available:
    "Ce document n'est pas disponible à cette étape (commande non confirmée, annulée, ou remise au comptoir).",
  payment_not_verified: "Le reçu n'est émis qu'après l'enregistrement d'un paiement vérifié.",
  reason_required: "Indiquez le motif de l'annulation (500 caractères au plus).",
  already_voided: "Ce document est déjà annulé.",
};

function pgError(error: unknown): { code?: string; hint?: string } {
  return typeof error === "object" && error !== null
    ? (error as { code?: string; hint?: string })
    : {};
}

function known(error: unknown): { ok: false; message: string } | null {
  const { code, hint } = pgError(error);
  if (code === "42501")
    return { ok: false, message: "Votre rôle ne permet pas de gérer les documents." };
  if (code === "P0002") return { ok: false, message: "Commande ou document introuvable." };
  if (hint && HINTS[hint]) return { ok: false, message: HINTS[hint] };
  return null;
}

export async function issueOrderDocument(
  userId: string,
  orderId: string,
  kind: DocumentKind,
): Promise<DocumentOutcome> {
  try {
    const [row] = await withActor(
      asUser(userId),
      (tx) => tx<{ result: { number: string; created: boolean } }[]>`
        select public.order_document_issue(${orderId}::uuid, ${kind}) as result`,
    );
    if (!row) throw new Error("émission sans résultat");
    return { ok: true, number: row.result.number, created: row.result.created };
  } catch (error) {
    const outcome = known(error);
    if (outcome) return outcome;
    throw error;
  }
}

export async function voidOrderDocument(
  userId: string,
  documentId: string,
  reason: string,
): Promise<DocumentOutcome> {
  try {
    const [row] = await withActor(
      asUser(userId),
      (tx) => tx<{ result: { number: string } }[]>`
        select public.order_document_void(${documentId}::uuid, ${reason}) as result`,
    );
    if (!row) throw new Error("annulation sans résultat");
    return { ok: true, number: row.result.number, created: false };
  } catch (error) {
    const outcome = known(error);
    if (outcome) return outcome;
    throw error;
  }
}
