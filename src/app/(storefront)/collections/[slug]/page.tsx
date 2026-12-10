import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ProductCard } from "@/components/commerce/product-card";
import { Container } from "@/components/layout/container";
import { getCollection } from "@/features/catalog/server/catalog";

type PageProps = { params: Promise<{ slug: string }> };

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

async function load(slug: string) {
  return SLUG.test(slug) && slug.length <= 80 ? getCollection(slug) : null;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const data = await load((await params).slug);
  if (!data) return { title: "Collection introuvable" };
  return {
    title: data.collection.name,
    description: `${data.collection.name} : ${data.products.length} produits du catalogue CIS-TECH.`,
    alternates: { canonical: `/collections/${data.collection.slug}` },
  };
}

export default async function CollectionPage({ params }: PageProps) {
  const data = await load((await params).slug);
  if (!data) notFound();
  const { collection, products } = data;
  return (
    <Container className="flex flex-col gap-10 py-10 sm:py-14">
      <nav aria-label="Fil d'Ariane" className="text-sm text-fg-muted">
        <ol className="flex flex-wrap gap-2">
          <li>
            <Link href="/" className="hover:underline">
              Accueil
            </Link>
            <span aria-hidden="true"> /</span>
          </li>
          <li>
            <Link href="/collections" className="hover:underline">
              Collections
            </Link>
            <span aria-hidden="true"> /</span>
          </li>
          <li aria-current="page" className="text-fg">
            {collection.name}
          </li>
        </ol>
      </nav>
      <header className="flex max-w-3xl flex-col gap-3">
        <h1 className="font-display text-4xl font-medium tracking-tight sm:text-5xl">
          {collection.name}
        </h1>
        {collection.description ? (
          <p className="text-fg-muted sm:text-lg">{collection.description}</p>
        ) : null}
        <p className="text-sm text-fg-muted">
          {products.length} produit{products.length > 1 ? "s" : ""}
        </p>
      </header>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 xl:grid-cols-4">
        {products.map((product, index) => (
          <li key={product.id}>
            <ProductCard product={product} priority={index < 4} />
          </li>
        ))}
      </ul>
    </Container>
  );
}
