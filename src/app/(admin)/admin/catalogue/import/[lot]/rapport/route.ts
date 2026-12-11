import { NextResponse, type NextRequest } from "next/server";

import { toCsv } from "@/features/catalog/import/format";
import { getImportReport } from "@/features/catalog/import/server/import";
import { logger } from "@/lib/logger";
import { getStaffSession } from "@/server/auth/staff";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTION_LABEL: Record<string, string> = {
  create: "Création",
  update: "Mise à jour",
  unchanged: "Inchangée",
  reject: "Rejetée",
};

/**
 * Rapport d'un import appliqué (D-051), en CSV : ligne, action, SKU, produit, détail.
 * Cellules neutralisées contre l'injection de formules ; lecture sous RLS.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ lot: string }> }) {
  const session = await getStaffSession();
  if (!session) {
    return NextResponse.redirect(
      new URL("/admin/connexion?suite=%2Fadmin%2Fcatalogue%2Fimport", request.url),
      { headers: PRIVATE_HEADERS },
    );
  }
  if (!session.permissions.has("catalog.write")) {
    return new NextResponse("Accès non autorisé.", { status: 403, headers: PRIVATE_HEADERS });
  }
  const { lot } = await params;
  if (!UUID.test(lot)) {
    return new NextResponse("Rapport introuvable.", { status: 404, headers: PRIVATE_HEADERS });
  }
  try {
    const found = await getImportReport(session.userId, lot);
    if (!found?.report) {
      return new NextResponse("Rapport introuvable.", { status: 404, headers: PRIVATE_HEADERS });
    }
    const csv = toCsv([
      ["ligne", "action", "sku", "produit", "detail"],
      ...found.report.rows.map((r) => [
        r.line,
        ACTION_LABEL[r.action] ?? r.action,
        r.sku,
        r.product,
        r.message,
      ]),
    ]);
    return new NextResponse(csv, {
      headers: {
        ...PRIVATE_HEADERS,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="rapport-import-${lot.slice(0, 8)}.csv"`,
      },
    });
  } catch {
    logger.error("admin.catalog_import_report_failed");
    return new NextResponse("Rapport indisponible.", { status: 500, headers: PRIVATE_HEADERS });
  }
}
