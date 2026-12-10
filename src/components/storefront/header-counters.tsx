"use client";

import { Heart, ShoppingBag } from "lucide-react";
import Link from "next/link";

import { cartCount, useCart, useCartHydrated, useFavorites } from "@/features/cart/store";

function CountBadge({ value }: { value: number }) {
  if (value <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className="tabular absolute -top-0.5 -right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[0.625rem] font-bold text-on-accent"
    >
      {value > 99 ? "99+" : value}
    </span>
  );
}

/** Raccourcis favoris / panier avec compteurs locaux (annoncés dans le libellé accessible). */
export function HeaderCounters() {
  const lines = useCart();
  const favorites = useFavorites();
  const hydrated = useCartHydrated();
  const items = hydrated ? cartCount(lines) : 0;
  const favs = hydrated ? favorites.length : 0;
  return (
    <div className="flex items-center gap-0.5 max-lg:ml-0 lg:ml-0">
      <Link
        href="/favoris"
        className="tap-target relative inline-flex items-center justify-center rounded-full hover:bg-surface-muted max-md:hidden"
        aria-label={favs ? `Favoris, ${favs} produit${favs > 1 ? "s" : ""}` : "Favoris"}
      >
        <Heart aria-hidden="true" className="size-5" strokeWidth={1.75} />
        <CountBadge value={favs} />
      </Link>
      <Link
        href="/panier"
        className="tap-target relative inline-flex items-center justify-center rounded-full hover:bg-surface-muted"
        aria-label={items ? `Panier, ${items} article${items > 1 ? "s" : ""}` : "Panier, vide"}
        data-testid="header-cart"
      >
        <ShoppingBag aria-hidden="true" className="size-5" strokeWidth={1.75} />
        <CountBadge value={items} />
      </Link>
    </div>
  );
}
