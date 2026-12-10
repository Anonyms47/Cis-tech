import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { listProducts } from "@/features/catalog/server/catalog";
import { formatXof } from "@/lib/commerce/money";
import { toPublicError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { enforceRateLimit } from "@/server/security/rate-limit";

export const dynamic = "force-dynamic";

const querySchema = z.string().trim().min(2).max(80);

/** Suggestions de recherche (6 produits publiés au maximum). Lecture seule, rôle visiteur. */
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  const limit = await enforceRateLimit("search");
  if (!limit.allowed) {
    return NextResponse.json({ items: [] }, { status: 429, headers });
  }
  const parsed = querySchema.safeParse(request.nextUrl.searchParams.get("q") ?? "");
  if (!parsed.success) return NextResponse.json({ items: [] }, { headers });
  try {
    const { items } = await listProducts({ q: parsed.data });
    return NextResponse.json(
      {
        items: items.slice(0, 6).map((p) => ({
          slug: p.slug,
          name: p.name,
          category: p.categoryName,
          price: p.priceMin === p.priceMax ? formatXof(p.priceMin) : `dès ${formatXof(p.priceMin)}`,
          image: p.image
            ? { src: p.image.src, width: p.image.width, height: p.image.height }
            : null,
        })),
      },
      { headers },
    );
  } catch (error) {
    logger.error("search.suggest_failed", { error });
    const publicError = toPublicError(error);
    return NextResponse.json(
      { items: [], error: publicError.message },
      { status: publicError.status, headers },
    );
  }
}
