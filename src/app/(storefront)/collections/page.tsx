import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ProductImageFallback } from "@/components/commerce/product-image-fallback";
import { ProductPhoto } from "@/components/commerce/product-photo";
import { Container } from "@/components/layout/container";
import { listCollections } from "@/features/catalog/server/catalog";
import { cn } from "@/lib/utils/cn";

export const metadata: Metadata = {
  title: "Collections",
  description: "Les collections du catalogue CIS-TECH, telles que publiées sur le site officiel.",
};

export default async function CollectionsPage() {
  const collections = await listCollections();
  return (
    <Container className="flex flex-col gap-10 py-10 sm:py-14">
      <header className="flex max-w-3xl flex-col gap-3">
        <p className="text-xs font-semibold tracking-[0.18em] text-fg-muted uppercase">Catalogue</p>
        <h1 className="font-display text-4xl font-medium tracking-tight sm:text-5xl">
          Collections
        </h1>
        <p className="text-fg-muted sm:text-lg">
          {collections.length} collections, reprises du site officiel avec leurs libellés
          d&apos;origine.
        </p>
      </header>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="collections-grid">
        {collections.map((collection, index) => (
          <li key={collection.slug} className={cn(index === 0 && "sm:col-span-2 lg:col-span-1")}>
            <Link
              href={`/collections/${collection.slug}`}
              className="chamfer group grid h-full grid-cols-[1fr_auto] gap-4 bg-surface-muted p-5 transition-colors duration-150 hover:bg-line"
            >
              <span className="flex flex-col justify-between gap-6">
                <span className="font-display text-xl font-semibold">{collection.name}</span>
                <span className="inline-flex items-center gap-1.5 text-sm text-fg-muted">
                  {collection.productCount} produit{collection.productCount > 1 ? "s" : ""}
                  <ArrowUpRight aria-hidden="true" className="size-4" />
                </span>
              </span>
              <span className="chamfer-sm relative size-28 overflow-hidden bg-white sm:size-32">
                {collection.image ? (
                  <ProductPhoto image={collection.image} sizes="128px" padding="p-3" />
                ) : (
                  <ProductImageFallback name={collection.name} />
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Container>
  );
}
