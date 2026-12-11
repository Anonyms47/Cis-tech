import { NextResponse, type NextRequest } from "next/server";

import { logger } from "@/lib/logger";
import { getStaffSession } from "@/server/auth/staff";
import { asUser, asVisitor, withActor } from "@/server/db/client";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Seuls les chemins générés par `catalog_image_add` sont servis (aucune traversée possible). */
const MEDIA_PATH =
  /^media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-thumb)?\.webp$/;

const notFound = () =>
  new NextResponse("Introuvable.", {
    status: 404,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });

/**
 * Photos produits téléversées par l'équipe (AD-02, D-055), stockées en base (`media_objects`).
 * La lecture passe par la RLS : un visiteur ne reçoit que les photos d'un produit visible en
 * boutique ; un membre de l'équipe avec `catalog.read` voit aussi les brouillons, sans cache partagé.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const path = `media/${(await params).path.join("/")}`;
  if (!MEDIA_PATH.test(path)) return notFound();

  const session = await getStaffSession();
  const staff = session?.permissions.has("catalog.read") ? session : null;
  try {
    const rows = await withActor(
      staff ? asUser(staff.userId) : asVisitor,
      (tx) =>
        tx<{ bytes: Uint8Array; sha256: string }[]>`
        select bytes, sha256 from public.media_objects where path = ${path}`,
    );
    const row = rows[0];
    if (!row) return notFound();
    return new NextResponse(Buffer.from(row.bytes), {
      headers: {
        "Content-Type": "image/webp",
        "Content-Length": String(row.bytes.byteLength),
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        ETag: `"${row.sha256}"`,
        // Le chemin change à chaque téléversement : un fichier public est immuable.
        "Cache-Control": staff
          ? "private, no-store, max-age=0"
          : "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    logger.error("media.read_failed", { error });
    return new NextResponse("Erreur.", { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
