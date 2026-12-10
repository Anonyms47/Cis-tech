import type { Metadata } from "next";

import { Container } from "@/components/layout/container";
import { FavoritesView } from "@/components/storefront/favorites-view";

export const metadata: Metadata = {
  title: "Favoris",
  robots: { index: false, follow: false },
};

export default function FavoritesPage() {
  return (
    <Container className="flex flex-col gap-8 py-10 sm:py-14">
      <header className="flex flex-col gap-2">
        <p className="text-xs font-semibold tracking-[0.18em] text-fg-muted uppercase">
          Sans compte
        </p>
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
          Mes favoris
        </h1>
      </header>
      <FavoritesView />
    </Container>
  );
}
