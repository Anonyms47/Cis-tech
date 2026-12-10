import { NextResponse, type NextRequest } from "next/server";

import { getRenderableDocument } from "@/features/documents/server/documents";
import { safeAdminPath } from "@/features/staff/redirect";
import { logger } from "@/lib/logger";
import { getStaffSession } from "@/server/auth/staff";
import { renderOrderDocumentPdf } from "@/server/documents/render-pdf";
import { enforceRateLimit } from "@/server/security/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Réponse privée : jamais mise en cache partagé, jamais indexée, jamais interprétée. */
const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
};

/**
 * PDF d'un document de commande (AD-05, D-048), pour l'équipe uniquement : session d'équipe
 * et permission `orders.read` vérifiées ici, puis lecture sous l'identité de l'agent (RLS).
 * Le rendu part exclusivement du contenu figé enregistré à l'émission.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ numero: string }> },
) {
  const session = await getStaffSession();
  if (!session) {
    const back = safeAdminPath(`${request.nextUrl.pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(
      new URL(`/admin/connexion?suite=${encodeURIComponent(back)}`, request.url),
      { headers: PRIVATE_HEADERS },
    );
  }
  if (!session.permissions.has("orders.read")) {
    return new NextResponse("Accès non autorisé.", { status: 403, headers: PRIVATE_HEADERS });
  }
  if (!(await enforceRateLimit("documentRender")).allowed) {
    return new NextResponse("Trop de demandes. Réessayez dans un instant.", {
      status: 429,
      headers: PRIVATE_HEADERS,
    });
  }

  const { numero } = await params;
  try {
    const document = await getRenderableDocument(session.userId, numero);
    if (!document) {
      return new NextResponse("Document introuvable.", { status: 404, headers: PRIVATE_HEADERS });
    }
    const pdf = await renderOrderDocumentPdf(document);
    const disposition =
      request.nextUrl.searchParams.get("telecharger") === "1" ? "attachment" : "inline";
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        ...PRIVATE_HEADERS,
        "Content-Type": "application/pdf",
        "Content-Length": String(pdf.byteLength),
        "Content-Disposition": `${disposition}; filename="${document.number}.pdf"`,
      },
    });
  } catch (error) {
    logger.error("admin.document_render_failed", { error });
    return new NextResponse("Le document n'a pas pu être produit.", {
      status: 500,
      headers: PRIVATE_HEADERS,
    });
  }
}
