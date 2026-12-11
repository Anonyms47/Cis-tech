import { NextResponse, type NextRequest } from "next/server";

import { templateCsv } from "@/features/catalog/import/format";
import { getStaffSession } from "@/server/auth/staff";

export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
};

/** Modèle d'import du catalogue (D-051) : en-têtes et exemples fictifs, équipe catalogue. */
export async function GET(request: NextRequest) {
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
  return new NextResponse(templateCsv(), {
    headers: {
      ...PRIVATE_HEADERS,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="modele-import-catalogue.csv"',
    },
  });
}
