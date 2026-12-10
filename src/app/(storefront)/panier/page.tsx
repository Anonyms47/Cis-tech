import type { Metadata } from "next";

import { Container } from "@/components/layout/container";
import { CartView } from "@/components/storefront/cart-view";

export const metadata: Metadata = {
  title: "Panier",
  robots: { index: false, follow: false },
};

export default function CartPage() {
  return (
    <Container className="flex flex-col gap-8 py-10 sm:py-14">
      <header className="flex flex-col gap-2">
        <p className="text-xs font-semibold tracking-[0.18em] text-fg-muted uppercase">Commande</p>
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
          Ton panier
        </h1>
      </header>
      <CartView />
    </Container>
  );
}
