import Image from "next/image";

import { photoSource } from "@/features/catalog/media/source";
import type { ProductImage } from "@/features/catalog/types";
import { cn } from "@/lib/utils/cn";

/**
 * Photo produit dans sa plaque : un packshot (fond clair) est fondu et entièrement visible ;
 * une photo en situation remplit le cadre. Classement mesuré à l'import, pas à l'œil.
 */
export function ProductPhoto({
  image,
  alt = "",
  sizes,
  priority = false,
  padding = "p-[8%]",
  className,
}: {
  image: ProductImage;
  alt?: string;
  sizes: string;
  priority?: boolean;
  padding?: string;
  className?: string;
}) {
  const scene = image.presentation === "scene";
  return (
    <Image
      {...photoSource(image.src, sizes)}
      alt={alt}
      width={image.width}
      height={image.height}
      sizes={sizes}
      priority={priority}
      loading={priority ? "eager" : undefined}
      className={cn(
        "size-full",
        scene ? "object-cover" : cn("packshot object-contain", padding),
        className,
      )}
    />
  );
}
