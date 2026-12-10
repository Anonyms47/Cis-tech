"use client";

import { Compass, Heart, House, LayoutGrid, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cartCount, useCart, useCartHydrated, useFavorites } from "@/features/cart/store";
import { cn } from "@/lib/utils/cn";

const TABS = [
  { href: "/", label: "Accueil", icon: House, match: (p: string) => p === "/" },
  {
    href: "/boutique",
    label: "Boutique",
    icon: LayoutGrid,
    match: (p: string) =>
      p.startsWith("/boutique") || p.startsWith("/produits") || p.startsWith("/collections"),
  },
  {
    href: "/finder",
    label: "Trouver",
    icon: Compass,
    match: (p: string) => p.startsWith("/finder"),
  },
  {
    href: "/favoris",
    label: "Favoris",
    icon: Heart,
    match: (p: string) => p.startsWith("/favoris"),
  },
  {
    href: "/panier",
    label: "Panier",
    icon: ShoppingBag,
    match: (p: string) => p.startsWith("/panier"),
  },
] as const;

/** Masquée pendant la commande et sur les fiches (barre d'achat collante) : une seule action prioritaire. */
const HIDDEN_ON = ["/commande", "/confirmation", "/produits/"];

export function MobileTabBar() {
  const pathname = usePathname();
  const lines = useCart();
  const favorites = useFavorites();
  const hydrated = useCartHydrated();
  if (HIDDEN_ON.some((p) => pathname.startsWith(p))) return null;
  const counts: Record<string, number> = {
    "/panier": hydrated ? cartCount(lines) : 0,
    "/favoris": hydrated ? favorites.length : 0,
  };
  return (
    <nav
      aria-label="Raccourcis"
      className="pb-safe fixed inset-x-0 bottom-0 z-[var(--z-sticky)] border-t border-line bg-background/95 backdrop-blur-sm md:hidden"
      data-testid="mobile-tab-bar"
    >
      <ul className="grid grid-cols-5">
        {TABS.map(({ href, label, icon: Icon, match }) => {
          const current = match(pathname);
          const count = counts[href] ?? 0;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "relative flex h-14 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-medium",
                  current ? "text-fg" : "text-fg-subtle",
                )}
              >
                <span className="relative">
                  <Icon
                    aria-hidden="true"
                    className="size-[22px]"
                    strokeWidth={current ? 2 : 1.6}
                  />
                  {count > 0 ? (
                    <span className="tabular absolute -top-1 -right-2.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[0.5625rem] font-bold text-on-accent">
                      {count > 99 ? "99+" : count}
                    </span>
                  ) : null}
                </span>
                {label}
                {count > 0 ? <span className="sr-only">, {count}</span> : null}
                {current ? (
                  <span aria-hidden="true" className="absolute top-0 h-0.5 w-6 bg-fg" />
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
