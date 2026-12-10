"use client";

import { ChevronRight, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import type { CategoryNode } from "@/features/catalog/types";

/**
 * Menu mobile : `<dialog>` natif en mode modal (piège de focus, Échap, arrière-plan inerte
 * fournis par le navigateur). Le défilement de la page est bloqué tant qu'il est ouvert.
 */
export function MobileMenu({ tree }: { tree: CategoryNode[] }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pathname = usePathname();

  const close = () => dialogRef.current?.close();
  useEffect(close, [pathname]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const unlock = () => document.documentElement.style.removeProperty("overflow");
    dialog.addEventListener("close", unlock);
    return () => {
      dialog.removeEventListener("close", unlock);
      unlock();
    };
  }, []);

  return (
    <>
      <button
        type="button"
        className="tap-target inline-flex items-center justify-center rounded-full hover:bg-surface-muted lg:hidden"
        aria-label="Ouvrir le menu"
        aria-haspopup="dialog"
        onClick={() => {
          document.documentElement.style.overflow = "hidden";
          dialogRef.current?.showModal();
        }}
      >
        <Menu aria-hidden="true" className="size-5" strokeWidth={1.75} />
      </button>
      <dialog
        ref={dialogRef}
        aria-label="Menu"
        className="m-0 h-dvh max-h-none w-[min(24rem,88vw)] max-w-none bg-background p-0 text-fg backdrop:bg-black/40 open:flex open:flex-col"
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <div className="flex h-[var(--header-height)] shrink-0 items-center justify-between border-b border-line px-4 pt-[var(--safe-top)]">
          <p className="font-display text-lg font-medium">Menu</p>
          <button
            type="button"
            onClick={close}
            className="tap-target inline-flex items-center justify-center rounded-full hover:bg-surface-muted"
            aria-label="Fermer le menu"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        <nav
          aria-label="Navigation mobile"
          className="flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(1.5rem+var(--safe-bottom))]"
        >
          <p className="mt-6 mb-2 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
            Univers
          </p>
          <ul className="divide-y divide-line border-y border-line">
            {tree.map((u) => (
              <li key={u.slug}>
                <details className="group">
                  <summary className="flex min-h-13 cursor-pointer list-none items-center justify-between py-3 font-display text-lg [&::-webkit-details-marker]:hidden">
                    {u.name}
                    <ChevronRight
                      aria-hidden="true"
                      className="size-5 text-fg-subtle transition-transform duration-200 group-open:rotate-90"
                    />
                  </summary>
                  <ul className="flex flex-col pb-3 pl-1">
                    <li>
                      <Link
                        href={`/boutique?univers=${u.slug}`}
                        className="flex min-h-11 items-center text-sm font-semibold"
                      >
                        Tout voir <span className="sr-only">— {u.name}</span>
                      </Link>
                    </li>
                    {u.children.map((c) => (
                      <li key={c.slug}>
                        <Link
                          href={`/boutique?categorie=${c.slug}`}
                          className="flex min-h-11 items-center justify-between text-sm text-fg-muted"
                        >
                          {c.name}
                          <span className="tabular text-xs text-fg-subtle">{c.productCount}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
          <ul className="mt-6 flex flex-col">
            {[
              { href: "/boutique", label: "Toute la boutique" },
              { href: "/collections", label: "Collections" },
              { href: "/finder", label: "Trouver ma tech" },
              { href: "/favoris", label: "Favoris" },
              { href: "/suivi", label: "Suivre une commande" },
              { href: "/a-propos", label: "À propos de cette démonstration" },
            ].map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="flex min-h-12 items-center text-base font-medium">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </dialog>
    </>
  );
}
