"use client";

import {
  Boxes,
  ClipboardList,
  LayoutDashboard,
  Package,
  ScanLine,
  type LucideIcon,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils/cn";

export type AdminNavKey = "overview" | "orders" | "sale" | "catalog" | "stock";

const ITEMS: Record<AdminNavKey, { href: Route; label: string; icon: LucideIcon }> = {
  overview: { href: "/admin", label: "Vue d'ensemble", icon: LayoutDashboard },
  orders: { href: "/admin/commandes", label: "Commandes", icon: ClipboardList },
  sale: { href: "/admin/vente-rapide", label: "Vente", icon: ScanLine },
  catalog: { href: "/admin/catalogue", label: "Catalogue", icon: Package },
  stock: { href: "/admin/stock", label: "Stock", icon: Boxes },
};

const COLUMNS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-4",
  5: "grid-cols-5",
};

function isCurrent(href: string, pathname: string): boolean {
  return href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
}

/**
 * Navigation de la console. Les entrées non autorisées sont MASQUÉES (confort), mais
 * chaque page et chaque action revérifient la permission côté serveur.
 * `badges` : compteurs d'actions en attente (ex. commandes à confirmer).
 */
export function AdminNav({
  items,
  badges = {},
  variant,
}: {
  items: readonly AdminNavKey[];
  badges?: Partial<Record<AdminNavKey, number>>;
  variant: "sidebar" | "bottom";
}) {
  const pathname = usePathname();

  if (variant === "bottom") {
    return (
      <nav
        aria-label="Console"
        className="pb-safe fixed inset-x-0 bottom-0 z-[var(--z-sticky)] border-t border-line bg-background lg:hidden"
      >
        {/* Classes statiques : la CSP n'autorise pas les styles en ligne. */}
        <ul className={cn("grid", COLUMNS[items.length] ?? "grid-cols-4")}>
          {items.map((key) => {
            const { href, label, icon: Icon } = ITEMS[key];
            const current = isCurrent(href, pathname);
            const badge = badges[key] ?? 0;
            return (
              <li key={key}>
                <Link
                  href={href}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "relative flex h-14 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-medium",
                    current ? "text-fg" : "text-fg-muted",
                  )}
                >
                  <Icon aria-hidden="true" className="size-5" strokeWidth={current ? 2.25 : 1.75} />
                  {label}
                  {badge > 0 ? (
                    <span className="absolute top-1.5 left-[calc(50%+0.5rem)] min-w-5 rounded-full bg-interactive px-1 text-center text-[0.6875rem] leading-5 font-semibold text-on-interactive">
                      {badge}
                      <span className="sr-only"> en attente</span>
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav aria-label="Console">
      <ul className="flex flex-col gap-1">
        {items.map((key) => {
          const { href, label, icon: Icon } = ITEMS[key];
          const current = isCurrent(href, pathname);
          const badge = badges[key] ?? 0;
          return (
            <li key={key}>
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors duration-150",
                  current
                    ? "bg-surface-raised text-fg"
                    : "text-fg-muted hover:bg-surface hover:text-fg",
                )}
              >
                <Icon aria-hidden="true" className="size-[1.125rem]" />
                <span className="flex-1">{label}</span>
                {badge > 0 ? (
                  <span className="min-w-6 rounded-full bg-interactive px-1.5 text-center text-xs leading-6 font-semibold text-on-interactive">
                    {badge}
                    <span className="sr-only"> en attente</span>
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
