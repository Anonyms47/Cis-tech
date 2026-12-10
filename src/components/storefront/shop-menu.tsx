"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import type { CategoryNode } from "@/features/catalog/types";
import { cn } from "@/lib/utils/cn";

/**
 * Méga-menu « Boutique » : bouton de divulgation (clic + clavier, pas de survol seul).
 * Ce n'est PAS un `role=menu` : des liens dans une région, navigables à la tabulation.
 * Échap et clic extérieur ferment ; le focus revient au bouton.
 */
export function ShopMenu({ tree }: { tree: CategoryNode[] }) {
  // Le menu est lié à la page où il a été ouvert : toute navigation le referme.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const open = openOn === pathname;
  const setOpen = (value: boolean) => setOpenOn(value ? pathname : null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenOn(null);
        buttonRef.current?.focus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) {
        setOpenOn(null);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
        className="inline-flex h-11 items-center gap-1 rounded-md px-3 text-sm font-medium hover:bg-surface-muted aria-expanded:bg-surface-muted"
      >
        Boutique
        <ChevronDown
          aria-hidden="true"
          className={cn("size-4 transition-transform duration-200", open && "rotate-180")}
        />
      </button>
      <div
        ref={panelRef}
        id={panelId}
        hidden={!open}
        className="absolute inset-x-0 top-full border-b border-line bg-background shadow-md"
      >
        <div className="mx-auto grid max-w-[var(--container-max)] grid-cols-[1fr_minmax(16rem,22rem)] gap-10 px-[var(--gutter)] py-8">
          <div className="grid grid-cols-5 gap-6">
            {tree.map((universe) => (
              <section key={universe.slug} aria-labelledby={`${panelId}-${universe.slug}`}>
                <h2
                  id={`${panelId}-${universe.slug}`}
                  className="mb-3 font-display text-lg font-medium"
                >
                  <Link
                    href={`/boutique?univers=${universe.slug}`}
                    className="rounded-xs hover:text-accent"
                  >
                    {universe.name}
                  </Link>
                </h2>
                <ul className="flex flex-col gap-1.5 text-sm">
                  {universe.children.map((c) => (
                    <li key={c.slug}>
                      <Link
                        href={`/boutique?categorie=${c.slug}`}
                        className="flex items-baseline justify-between gap-2 rounded-xs py-1 text-fg-muted hover:text-fg"
                      >
                        <span>{c.name}</span>
                        <span className="tabular text-xs text-fg-subtle">{c.productCount}</span>
                      </Link>
                    </li>
                  ))}
                  <li>
                    <Link
                      href={`/boutique?univers=${universe.slug}`}
                      className="mt-1 inline-flex py-1 text-sm font-semibold underline-offset-4 hover:underline"
                    >
                      Tout voir
                      <span className="sr-only"> — {universe.name}</span>
                    </Link>
                  </li>
                </ul>
              </section>
            ))}
          </div>
          <div
            data-surface="dark"
            className="chamfer-corner flex flex-col justify-between gap-6 bg-background p-6 text-fg"
          >
            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold tracking-wide text-fg-subtle uppercase">
                Trouver ma tech
              </p>
              <p className="font-display text-xl leading-snug">
                Trois questions, jusqu&apos;à trois produits du catalogue, expliqués.
              </p>
            </div>
            <Link
              href="/finder"
              className="inline-flex h-11 items-center justify-center rounded-md bg-interactive px-5 text-sm font-semibold text-on-interactive hover:bg-interactive-hover"
            >
              Lancer le Finder
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
