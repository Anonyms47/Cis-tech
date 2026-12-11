"use client";

import { ArrowUpRight, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import { SITE } from "@/config/site";
import type { CategoryNode } from "@/features/catalog/types";
import { cn } from "@/lib/utils/cn";

type Phase = "closed" | "open" | "closing";

/** Durée de la fermeture animée (alignée sur `--duration-slow` + marge). */
const CLOSE_MS = 420;

const LINKS = [
  { href: "/boutique", label: "Toute la boutique" },
  { href: "/collections", label: "Collections" },
  { href: "/finder", label: "Trouver ma tech" },
  { href: "/favoris", label: "Favoris" },
  { href: "/suivi", label: "Suivre une commande" },
  { href: "/a-propos", label: "À propos" },
] as const;

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Icône burger « deux traits » qui se replie en croix. Les traits ne bougent que par
 * transform (translate + rotate).
 */
function BurgerGlyph({ cross }: { cross: boolean }) {
  return (
    <span aria-hidden="true" className="relative block h-3 w-5">
      <span
        className={cn(
          "absolute top-0 left-0 h-[1.5px] w-5 origin-center bg-current transition-transform duration-[var(--duration-slow)] ease-[var(--ease-enter)]",
          cross && "translate-y-[5.25px] rotate-45",
        )}
      />
      <span
        className={cn(
          "absolute bottom-0 left-0 h-[1.5px] origin-center bg-current transition-transform duration-[var(--duration-slow)] ease-[var(--ease-enter)]",
          cross ? "w-5 -translate-y-[5.25px] -rotate-45" : "w-3.5",
        )}
      />
    </span>
  );
}

/**
 * Menu mobile plein écran.
 *
 * - `<dialog>` natif en mode modal : piège de focus, Échap et arrière-plan inerte fournis par
 *   le navigateur ; défilement de la page bloqué pendant l'ouverture.
 * - Ouverture : une plaque Obsidian octogonale (géométrie de l'emblème) grandit depuis le
 *   bouton, puis les univers montent un à un. Uniquement `transform` et `opacity`.
 * - `prefers-reduced-motion` : ouverture et fermeture immédiates.
 */
export function MobileMenu({ tree }: { tree: CategoryNode[] }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>("closed");
  const [origin, setOrigin] = useState({ x: 28, y: 32 });
  const [expanded, setExpanded] = useState<string | null>(null);
  const pathname = usePathname();

  const finishClose = useCallback(() => {
    window.clearTimeout(closeTimer.current);
    dialogRef.current?.close();
    document.documentElement.style.removeProperty("overflow");
    setPhase("closed");
    setExpanded(null);
  }, []);

  const close = useCallback(() => {
    if (!dialogRef.current?.open) return;
    if (reducedMotion()) {
      finishClose();
      return;
    }
    setPhase("closing");
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(finishClose, CLOSE_MS);
  }, [finishClose]);

  const open = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) setOrigin({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    document.documentElement.style.overflow = "hidden";
    dialogRef.current?.showModal();
    // Deux images : le dialogue est peint fermé avant de passer à l'état ouvert (transition).
    requestAnimationFrame(() => requestAnimationFrame(() => setPhase("open")));
  };

  // Toute navigation referme le menu (sans animation : la nouvelle page est déjà là).
  useEffect(() => {
    if (dialogRef.current?.open) finishClose();
  }, [pathname, finishClose]);

  useEffect(
    () => () => {
      window.clearTimeout(closeTimer.current);
      document.documentElement.style.removeProperty("overflow");
    },
    [],
  );

  const isOpen = phase === "open";
  // Rayon assez grand pour couvrir tout l'écran depuis le bouton.
  const plate = {
    left: origin.x,
    top: origin.y,
    width: "300vmax",
    height: "300vmax",
    "--chamfer": "29.3%",
  } as CSSProperties;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="tap-target inline-flex items-center justify-center lg:hidden"
        aria-label="Ouvrir le menu"
        aria-haspopup="dialog"
        onClick={open}
      >
        <BurgerGlyph cross={false} />
      </button>
      <dialog
        ref={dialogRef}
        aria-label="Menu"
        data-surface="dark"
        data-phase={phase}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        className="m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-transparent p-0 text-fg backdrop:bg-transparent open:flex open:flex-col"
      >
        {/* Plaque octogonale : grandit depuis le bouton (transform seul). */}
        <div
          aria-hidden="true"
          style={plate}
          className={cn(
            "chamfer pointer-events-none fixed -translate-x-1/2 -translate-y-1/2 bg-background",
            "transition-transform ease-[var(--ease-enter)] motion-reduce:transition-none",
            isOpen
              ? "scale-100 duration-[640ms]"
              : "scale-[0.004] duration-[420ms] ease-[var(--ease-exit)]",
          )}
        />
        {/* Octogone filaire décoratif, en lente rotation. */}
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          className={cn(
            "pointer-events-none fixed -right-24 -bottom-24 size-80 text-line transition-[opacity,transform] duration-[900ms] ease-[var(--ease-enter)] motion-reduce:transition-none",
            isOpen ? "rotate-[22.5deg] opacity-100" : "rotate-0 opacity-0",
          )}
        >
          <path
            d="M29.3 1H70.7L99 29.3V70.7L70.7 99H29.3L1 70.7V29.3Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="0.5"
          />
          <path
            d="M35 15H65L85 35V65L65 85H35L15 65V35Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="0.5"
          />
        </svg>

        <div className="relative flex h-[var(--header-height)] shrink-0 items-center justify-between px-[var(--gutter)] pt-[var(--safe-top)]">
          <button
            type="button"
            onClick={close}
            className="tap-target -ml-[calc((var(--tap-target-min)-1.25rem)/2)] inline-flex items-center justify-center"
            aria-label="Fermer le menu"
          >
            <BurgerGlyph cross={isOpen} />
          </button>
          <p
            className={cn(
              "text-xs font-semibold tracking-[0.2em] text-fg-subtle uppercase transition-opacity duration-300",
              isOpen ? "opacity-100 delay-200" : "opacity-0",
            )}
          >
            {SITE.brandName} · Dakar
          </p>
        </div>

        <nav
          aria-label="Navigation mobile"
          className="relative flex flex-1 flex-col overflow-y-auto overscroll-contain px-[var(--gutter)] pb-[calc(1.5rem+var(--safe-bottom))]"
        >
          <ol className="mt-4 flex flex-col">
            {tree.map((u, i) => {
              const panelId = `menu-univers-${u.slug}`;
              const isExpanded = expanded === u.slug;
              return (
                <li
                  key={u.slug}
                  style={{ transitionDelay: isOpen ? `${160 + i * 55}ms` : "0ms" }}
                  className={cn(
                    "border-b border-line transition-[opacity,transform] duration-500 ease-[var(--ease-enter)] motion-reduce:transition-none",
                    isOpen ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0",
                  )}
                >
                  <div className="flex items-center gap-3">
                    <Link
                      href={`/boutique?univers=${u.slug}`}
                      className="group flex min-h-16 flex-1 items-baseline gap-4 py-3"
                    >
                      <span className="tabular w-6 text-xs text-fg-subtle">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span className="font-display text-[2rem] leading-none font-medium tracking-tight transition-transform duration-300 ease-[var(--ease-enter)] group-hover:translate-x-1">
                        {u.name}
                      </span>
                    </Link>
                    {u.children.length > 0 ? (
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        aria-controls={panelId}
                        aria-label={`Catégories ${u.name}`}
                        onClick={() => setExpanded(isExpanded ? null : u.slug)}
                        className="tap-target inline-flex items-center justify-center"
                      >
                        <Plus
                          aria-hidden="true"
                          strokeWidth={1.5}
                          className={cn(
                            "size-5 transition-transform duration-300 ease-[var(--ease-enter)]",
                            isExpanded && "rotate-45",
                          )}
                        />
                      </button>
                    ) : null}
                  </div>
                  {u.children.length > 0 ? (
                    <ul
                      id={panelId}
                      hidden={!isExpanded}
                      className="flex flex-wrap gap-2 pb-5 pl-10"
                    >
                      {u.children.map((c) => (
                        <li key={c.slug}>
                          <Link
                            href={`/boutique?categorie=${c.slug}`}
                            className="btn btn-secondary inline-flex h-11 items-center px-3.5 text-sm"
                          >
                            {c.name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ol>

          <ul
            style={{ transitionDelay: isOpen ? `${180 + tree.length * 55}ms` : "0ms" }}
            className={cn(
              "mt-8 grid grid-cols-2 gap-x-4 transition-[opacity,transform] duration-500 ease-[var(--ease-enter)] motion-reduce:transition-none",
              isOpen ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0",
            )}
          >
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  className="group flex min-h-12 items-center gap-1.5 text-sm font-medium text-fg-muted hover:text-fg"
                >
                  {l.label}
                  <ArrowUpRight
                    aria-hidden="true"
                    className="size-3.5 opacity-0 transition-[opacity,transform] duration-300 group-hover:translate-x-0.5 group-hover:opacity-100"
                  />
                </Link>
              </li>
            ))}
          </ul>

          <p
            className={cn(
              "mt-auto pt-10 font-display text-xl text-fg-subtle transition-opacity duration-700 motion-reduce:transition-none",
              isOpen ? "opacity-100 delay-500" : "opacity-0",
            )}
          >
            {SITE.tagline}.
          </p>
        </nav>
      </dialog>
    </>
  );
}
