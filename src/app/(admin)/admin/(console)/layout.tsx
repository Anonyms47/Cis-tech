import { LogOut, Store } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { AdminNav, type AdminNavKey } from "@/components/admin/admin-nav";
import { CommandPalette, SearchTrigger } from "@/components/admin/command-palette";
import { Logo } from "@/components/brand/logo";
import { shortcutsFor } from "@/features/admin-search/rules";
import { countOrdersByQueue } from "@/features/orders/server/admin-orders";
import { staffLogoutAction } from "@/features/staff/actions";
import { requireStaffSession } from "@/server/auth/staff-page";

export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  const session = await requireStaffSession();
  const items: AdminNavKey[] = ["overview"];
  if (session.permissions.has("orders.read")) items.push("orders");
  if (session.permissions.has("orders.manage")) items.push("sale");
  if (session.permissions.has("catalog.read")) items.push("catalog");
  if (session.permissions.has("inventory.read")) items.push("stock");
  const pending = session.permissions.has("orders.read")
    ? (await countOrdersByQueue(session.userId))["a-confirmer"]
    : 0;
  const badges = { orders: pending };
  // Raccourcis filtrés ici, côté serveur : le navigateur ne reçoit que ceux autorisés.
  const shortcuts = shortcutsFor(session.permissions).map(
    ({ key, label, hint, href, keywords }) => ({ key, label, hint, href, keywords }),
  );

  const account = (
    <div className="flex flex-col gap-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-fg">{session.displayName}</p>
        <p className="truncate text-xs text-fg-muted">
          {session.roleLabel}
          {session.source === "demo" ? " · compte fictif" : null}
        </p>
      </div>
      <form action={staffLogoutAction}>
        <button
          type="submit"
          className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm font-medium text-fg-muted transition-colors hover:bg-surface hover:text-fg"
        >
          <LogOut aria-hidden="true" className="size-[1.125rem]" />
          Se déconnecter
        </button>
      </form>
    </div>
  );

  return (
    <div className="min-h-dvh bg-surface-muted lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      <aside
        data-surface="dark"
        className="sticky top-0 hidden h-dvh flex-col gap-8 overflow-y-auto px-4 py-6 lg:flex"
      >
        <Link href="/admin" className="flex items-center gap-3 rounded-md px-2 py-1">
          <Logo variant="symbol" height={32} />
          <span className="font-display text-sm tracking-[0.16em] uppercase">Control</span>
        </Link>
        <SearchTrigger variant="sidebar" />
        <AdminNav items={items} badges={badges} variant="sidebar" />
        <div className="mt-auto flex flex-col gap-4 border-t border-line pt-4">
          <Link
            href="/"
            className="flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium text-fg-muted transition-colors hover:bg-surface hover:text-fg"
          >
            <Store aria-hidden="true" className="size-[1.125rem]" />
            Voir la boutique
          </Link>
          {account}
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header
          data-surface="dark"
          className="sticky top-0 z-[var(--z-sticky)] flex h-14 items-center justify-between gap-3 px-4 lg:hidden"
        >
          <Link href="/admin" className="flex items-center gap-2.5">
            <Logo variant="symbol" height={28} />
            <span className="font-display text-xs tracking-[0.16em] uppercase">Control</span>
          </Link>
          <div className="flex items-center gap-1">
            <SearchTrigger variant="header" />
            <details className="relative">
              <summary className="flex min-h-11 cursor-pointer list-none items-center rounded-md px-3 text-sm font-medium text-fg-muted [&::-webkit-details-marker]:hidden">
                {session.roleLabel}
              </summary>
              <div className="absolute right-0 mt-2 w-64 rounded-lg bg-surface p-4 shadow-lg">
                {account}
              </div>
            </details>
          </div>
        </header>

        <main id="contenu" tabIndex={-1} className="flex-1 pb-24 outline-none lg:pb-10">
          {children}
        </main>
      </div>

      <AdminNav items={items} badges={badges} variant="bottom" />
      <CommandPalette shortcuts={shortcuts} />
    </div>
  );
}
