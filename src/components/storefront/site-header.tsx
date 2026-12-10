import Link from "next/link";
import { Suspense } from "react";

import { Logo } from "@/components/brand/logo";
import { getCategoryTree } from "@/features/catalog/server/catalog";

import { HeaderCounters } from "./header-counters";
import { MobileMenu } from "./mobile-menu";
import { SearchBox } from "./search-box";
import { ShopMenu } from "./shop-menu";

/** En-tête de la boutique : clair, compact, logo horizontal (D-004). */
export async function SiteHeader() {
  const tree = await getCategoryTree();
  return (
    <header className="sticky top-0 z-[var(--z-header)] border-b border-line bg-background/95 backdrop-blur-sm supports-[backdrop-filter]:bg-background/85">
      <div className="mx-auto flex h-[var(--header-height)] max-w-[var(--container-max)] items-center gap-2 px-[var(--gutter)] lg:gap-6">
        <MobileMenu tree={tree} />
        <Link
          href="/"
          className="flex shrink-0 items-center rounded-sm max-lg:mx-auto"
          aria-label="CIS-TECH, accueil"
        >
          <Logo context="header-mobile" decorative className="lg:hidden" />
          <Logo context="header-desktop" decorative className="max-lg:hidden" />
        </Link>
        <nav aria-label="Navigation principale" className="max-lg:hidden">
          <ul className="flex items-center gap-1">
            <li>
              <ShopMenu tree={tree} />
            </li>
            <li>
              <Link
                href="/collections"
                className="inline-flex h-11 items-center rounded-md px-3 text-sm font-medium hover:bg-surface-muted"
              >
                Collections
              </Link>
            </li>
            <li>
              <Link
                href="/finder"
                className="inline-flex h-11 items-center rounded-md px-3 text-sm font-medium hover:bg-surface-muted"
              >
                Trouver ma tech
              </Link>
            </li>
          </ul>
        </nav>
        <div className="ml-auto hidden max-w-md flex-1 md:block">
          <Suspense fallback={<div className="h-11 rounded-full border border-line-strong" />}>
            <SearchBox id="recherche-entete" />
          </Suspense>
        </div>
        <HeaderCounters />
      </div>
      <div className="px-[var(--gutter)] pb-3 md:hidden">
        <Suspense fallback={<div className="h-11 rounded-full border border-line-strong" />}>
          <SearchBox id="recherche-mobile" />
        </Suspense>
      </div>
    </header>
  );
}
