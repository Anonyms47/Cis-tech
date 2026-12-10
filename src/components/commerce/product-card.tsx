import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import type { ProductCard as ProductCardData } from "@/features/catalog/types";
import { formatXof } from "@/lib/commerce/money";
import { cn } from "@/lib/utils/cn";

import { AvailabilityLabel } from "./availability";
import { FavoriteButton } from "./favorite-button";
import { ProductImageFallback } from "./product-image-fallback";
import { ProductPhoto } from "./product-photo";

/**
 * Carte produit. Pas de « boîte » : une plaque Ice Silver chanfreinée porte le packshot,
 * la typographie fait le reste. Le lien couvre toute la carte (cible tactile généreuse) ;
 * le bouton favori reste un contrôle distinct, au-dessus du lien.
 */
export function ProductCard({
  product,
  priority = false,
  sizes = "(min-width: 1280px) 22vw, (min-width: 768px) 30vw, 46vw",
  className,
}: {
  product: ProductCardData;
  priority?: boolean;
  sizes?: string;
  className?: string;
}) {
  const priceLabel =
    product.priceMin === product.priceMax
      ? formatXof(product.priceMin)
      : `dès ${formatXof(product.priceMin)}`;

  return (
    <article className={cn("group relative flex flex-col gap-3", className)}>
      <div className="relative">
        <div className="chamfer relative aspect-[4/5] overflow-hidden bg-surface-muted">
          {product.image ? (
            <ProductPhoto
              image={product.image}
              sizes={sizes}
              priority={priority}
              className="transition-transform duration-[220ms] ease-standard group-hover:scale-[1.03] motion-reduce:group-hover:scale-100"
            />
          ) : (
            <ProductImageFallback name={product.name} />
          )}
        </div>
        <FavoriteButton
          slug={product.slug}
          name={product.name}
          className="absolute top-2 right-2 z-[2]"
        />
      </div>
      <div className="flex flex-col gap-1">
        {product.isDemo ? (
          <Badge tone="demo" className="self-start">
            Produit fictif [DÉMO]
          </Badge>
        ) : null}
        {product.categoryName ? (
          <p className="text-[0.6875rem] font-semibold tracking-wide text-fg-subtle uppercase">
            {product.categoryName}
          </p>
        ) : null}
        <h3 className="font-display text-base leading-snug font-medium text-balance">
          <Link
            href={`/produits/${product.slug}`}
            className="rounded-xs after:absolute after:inset-0 after:z-[1] after:content-['']"
          >
            {product.name}
          </Link>
        </h3>
        <p className="tabular text-sm font-semibold">{priceLabel}</p>
        <AvailabilityLabel availability={product.availability} />
      </div>
    </article>
  );
}
