"use client";

import { ArrowRight, ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { buttonStyles } from "@/components/ui/button";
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
        className="group relative inline-flex h-11 items-center gap-1.5 px-3 text-sm font-medium"
      >
        Boutique
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-4 transition-transform duration-300 ease-[var(--ease-enter)]",
            open && "rotate-180",
          )}
        />
        {/* Trait Signal sous l'entrée active (transform seul). */}
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-x-3 bottom-1.5 h-0.5 origin-left bg-accent transition-transform duration-300 ease-[var(--ease-enter)]",
            open ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100",
          )}
        />
      </button>
      <div
        ref={panelRef}
        id={panelId}
        inert={!open}
        className={cn(
          "absolute inset-x-0 top-full border-b border-line bg-background shadow-md transition-[opacity,transform,visibility] ease-[var(--ease-enter)] motion-reduce:transition-none",
          open
            ? "visible translate-y-0 opacity-100 duration-300"
            : "invisible -translate-y-2 opacity-0 duration-200",
        )}
      >
        <div className="mx-auto grid max-w-[var(--container-max)] grid-cols-[1fr_minmax(16rem,22rem)] gap-10 px-[var(--gutter)] py-8">
          <div className="grid grid-cols-5 gap-6">
            {tree.map((universe, i) => (
              <section
                key={universe.slug}
                aria-labelledby={`${panelId}-${universe.slug}`}
                style={{ transitionDelay: open ? `${60 + i * 40}ms` : "0ms" }}
                className={cn(
                  "group/col transition-[opacity,transform] duration-500 ease-[var(--ease-enter)] motion-reduce:transition-none",
                  open ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0",
                )}
              >
                <span aria-hidden="true" className="tabular mb-2 block text-xs text-fg-subtle">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h2
                  id={`${panelId}-${universe.slug}`}
                  className="relative mb-4 pb-3 font-display text-lg font-medium"
                >
                  <Link href={`/boutique?univers=${universe.slug}`} className="rounded-xs">
                    {universe.name}
                  </Link>
                  <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-px bg-line" />
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 h-px w-full origin-left scale-x-0 bg-accent transition-transform duration-500 ease-[var(--ease-enter)] group-hover/col:scale-x-100"
                  />
                </h2>
                <ul className="flex flex-col gap-1.5 text-sm">
                  {universe.children.map((c) => (
                    <li key={c.slug}>
                      <Link
                        href={`/boutique?categorie=${c.slug}`}
                        className="inline-flex py-1 text-fg-muted transition-[color,transform] duration-200 hover:translate-x-0.5 hover:text-fg"
                      >
                        <span>{c.name}</span>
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
            <Link href="/finder" className={buttonStyles({ className: "self-start" })}>
              Lancer le Finder
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
