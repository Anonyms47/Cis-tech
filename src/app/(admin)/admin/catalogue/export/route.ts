import { NextResponse, type NextRequest } from "next/server";

import { parseCatalogFilter } from "@/features/catalog/admin-rules";
import { toCsv } from "@/features/catalog/import/format";
import { exportCatalog } from "@/features/catalog/server/export";
import { logger } from "@/lib/logger";
import { getStaffSession } from "@/server/auth/staff";
import { enforceRateLimit } from "@/server/security/rate-limit";

export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Export CSV du catalogue (AD-02, D-052), filtres de la liste respectés. Colonnes selon les
 * droits relus en base : coûts avec `margins.view`, stock avec `inventory.read`.
 */
export async function GET(request: NextRequest) {
  const session = await getStaffSession();
  if (!session) {
    return NextResponse.redirect(
      new URL("/admin/connexion?suite=%2Fadmin%2Fcatalogue", request.url),
      { headers: PRIVATE_HEADERS },
    );
  }
  if (!session.permissions.has("catalog.read")) {
    return new NextResponse("Accès non autorisé.", { status: 403, headers: PRIVATE_HEADERS });
  }
  if (!(await enforceRateLimit("catalogExport")).allowed) {
    return new NextResponse("Trop de demandes. Réessayez dans un instant.", {
      status: 429,
      headers: PRIVATE_HEADERS,
    });
  }

  const params = request.nextUrl.searchParams;
  const category = params.get("categorie") ?? "";
  try {
    const result = await exportCatalog(
      session.userId,
      {
        filter: parseCatalogFilter(params.get("statut") ?? undefined),
        categoryId: UUID.test(category) ? category : null,
        q: params.get("q")?.trim().slice(0, 80) || null,
      },
      {
        costs: session.permissions.has("margins.view"),
        stock: session.permissions.has("inventory.read"),
      },
    );
    // Compteurs seulement : jamais le contenu ni les filtres saisis.
    logger.info("admin.catalog_exported", {
      rows: result.rows.length - 1,
      truncated: result.truncated,
    });
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Dakar" }).format(new Date());
    return new NextResponse(toCsv(result.rows), {
      headers: {
        ...PRIVATE_HEADERS,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="catalogue-${day}.csv"`,
        ...(result.truncated ? { "X-Export-Truncated": "1" } : {}),
      },
    });
  } catch (error) {
    logger.error("admin.catalog_export_failed", { error });
    return new NextResponse("L'export n'a pas pu être produit.", {
      status: 500,
      headers: PRIVATE_HEADERS,
    });
  }
}
