"use client";

import { ArrowRight, CornerDownLeft, Loader2, Search } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { adminSearchAction } from "@/features/admin-search/actions";
import {
  matchShortcuts,
  SEARCH_MAX_LENGTH,
  SEARCH_MIN_LENGTH,
  type SearchGroup,
} from "@/features/admin-search/rules";
import { cn } from "@/lib/utils/cn";

/** Événement interne : les déclencheurs (barre latérale, en-tête mobile) ouvrent la palette. */
const OPEN_EVENT = "cis:admin-search";
const DEBOUNCE_MS = 200;

export interface PaletteShortcut {
  key: string;
  label: string;
  hint: string;
  href: Route;
  keywords: string;
}

interface Option {
  id: string;
  group: string;
  label: string;
  detail: string;
  href: Route;
  kind: "shortcut" | "hit" | "more";
}

const noop = () => () => {};
function isApplePlatform(): boolean {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /mac|iphone|ipad/i.test(nav.userAgentData?.platform ?? nav.platform ?? "");
}

/** Libellé du raccourci selon la plateforme, sans écart d'hydratation (« Ctrl » côté serveur). */
function useShortcutLabel(): string {
  return useSyncExternalStore(
    noop,
    () => (isApplePlatform() ? "⌘ K" : "Ctrl K"),
    () => "Ctrl K",
  );
}

export function SearchTrigger({ variant }: { variant: "sidebar" | "header" }) {
  const shortcut = useShortcutLabel();
  const open = () => window.dispatchEvent(new Event(OPEN_EVENT));
  if (variant === "header") {
    return (
      <button
        type="button"
        onClick={open}
        aria-label="Recherche globale"
        aria-haspopup="dialog"
        className="flex size-11 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-surface hover:text-fg"
      >
        <Search aria-hidden="true" className="size-5" />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={open}
      aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K"
      className="flex min-h-11 w-full items-center gap-3 rounded-md border border-line px-3 text-sm text-fg-muted transition-colors hover:bg-surface hover:text-fg"
    >
      <Search aria-hidden="true" className="size-[1.125rem]" />
      <span className="flex-1 text-left">Recherche globale</span>
      <kbd className="rounded border border-line px-1.5 py-0.5 font-sans text-xs">{shortcut}</kbd>
    </button>
  );
}

/**
 * Palette de recherche globale (AD-01, D-050) : Ctrl/Cmd+K, combobox accessible
 * (aria-activedescendant, flèches, Entrée, Échap). Les raccourcis reçus sont déjà
 * filtrés par permission côté serveur ; les résultats de données viennent d'une
 * Server Action qui revérifie session, permissions et RLS.
 */
export function CommandPalette({ shortcuts }: { shortcuts: readonly PaletteShortcut[] }) {
  const router = useRouter();
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const request = useRef(0);

  const [query, setQuery] = useState("");
  const [groups, setGroups] = useState<SearchGroup[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(0);

  const openPalette = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    request.current += 1;
    setQuery("");
    setGroups([]);
    setStatus("idle");
    setError(null);
    setActive(0);
    dialog.showModal();
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (dialogRef.current?.open) dialogRef.current.close();
        else openPalette();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, openPalette);
    // Écouteurs branchés : la console est hydratée (repère pour les tests de bout en bout,
    // qui ne doivent pas agir avant que les gestionnaires d'événements existent).
    const dialog = dialogRef.current;
    dialog?.setAttribute("data-ready", "");
    return () => {
      dialog?.removeAttribute("data-ready");
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, openPalette);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [openPalette]);

  function search(value: string) {
    setQuery(value);
    setActive(0);
    setError(null);
    if (timer.current) clearTimeout(timer.current);
    const term = value.trim();
    const ticket = ++request.current;
    if (term.length < SEARCH_MIN_LENGTH) {
      setGroups([]);
      setStatus("idle");
      return;
    }
    setStatus("loading");
    timer.current = setTimeout(() => {
      void adminSearchAction(term).then(
        (result) => {
          if (ticket !== request.current) return; // réponse périmée : une frappe plus récente prime
          if (result.ok) {
            setGroups(result.groups);
            setStatus("done");
          } else {
            setGroups([]);
            setError(result.message);
            setStatus("error");
          }
        },
        () => {
          if (ticket !== request.current) return;
          setGroups([]);
          setError("La recherche est momentanément indisponible.");
          setStatus("error");
        },
      );
    }, DEBOUNCE_MS);
  }

  const options = useMemo<Option[]>(() => {
    const list: Option[] = matchShortcuts(shortcuts, query).map((s) => ({
      id: `${id}-s-${s.key}`,
      group: query.trim() ? "Aller à" : "Raccourcis",
      label: s.label,
      detail: s.hint,
      href: s.href,
      kind: "shortcut",
    }));
    for (const group of groups) {
      for (const hit of group.hits) {
        list.push({
          id: `${id}-${group.key}-${hit.id}`,
          group: group.label,
          label: hit.title,
          detail: hit.detail,
          href: hit.href,
          kind: "hit",
        });
      }
      if (group.more) {
        list.push({
          id: `${id}-${group.key}-more`,
          group: group.label,
          label: `Voir tous les résultats dans ${group.label.toLowerCase()}`,
          detail: "",
          href: group.more,
          kind: "more",
        });
      }
    }
    return list;
  }, [groups, id, query, shortcuts]);

  const sections = useMemo(() => {
    const map = new Map<string, Option[]>();
    for (const option of options) map.set(option.group, [...(map.get(option.group) ?? []), option]);
    return [...map.entries()];
  }, [options]);

  const current = options[Math.min(active, options.length - 1)];

  function go(option: Option | undefined) {
    if (!option) return;
    dialogRef.current?.close();
    router.push(option.href);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // Un champ « search » non vide consomme Échap pour s'effacer : on ferme directement.
    if (event.key === "Escape") {
      event.preventDefault();
      dialogRef.current?.close();
      return;
    }
    if (options.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => (index + 1) % options.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => (index - 1 + options.length) % options.length);
    } else if (event.key === "Home") {
      event.preventDefault();
      setActive(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActive(options.length - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(current);
    }
  }

  useEffect(() => {
    if (current) document.getElementById(current.id)?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const term = query.trim();
  const hits = options.filter((o) => o.kind === "hit").length;
  const announcement =
    status === "loading"
      ? "Recherche en cours…"
      : status === "error"
        ? (error ?? "")
        : status === "done"
          ? hits === 0
            ? `Aucun résultat pour « ${term} ».`
            : `${hits} résultat${hits > 1 ? "s" : ""}.`
          : "";

  const listId = `${id}-list`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${id}-title`}
      onClick={(event) => {
        // Clic sur le fond (hors panneau) : fermeture, comme Échap.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="mx-auto mt-[8vh] mb-auto w-[min(40rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl bg-surface p-0 text-left text-fg shadow-lg backdrop:bg-black/50"
    >
      <h2 id={`${id}-title`} className="sr-only">
        Recherche globale
      </h2>
      <div className="flex items-center gap-3 border-b border-line px-4">
        {status === "loading" ? (
          <Loader2
            aria-hidden="true"
            className="size-5 shrink-0 animate-spin text-fg-muted motion-reduce:animate-none"
          />
        ) : (
          <Search aria-hidden="true" className="size-5 shrink-0 text-fg-muted" />
        )}
        <label htmlFor={`${id}-input`} className="sr-only">
          Rechercher une commande, un client, un produit ou une page
        </label>
        <input
          ref={inputRef}
          id={`${id}-input`}
          type="search"
          role="combobox"
          aria-expanded={options.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={current?.id}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={SEARCH_MAX_LENGTH}
          value={query}
          onChange={(event) => search(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Commande, téléphone, client, produit, SKU…"
          className="min-h-14 flex-1 bg-transparent text-base outline-none placeholder:text-fg-muted [&::-webkit-search-cancel-button]:hidden"
        />
        <kbd className="hidden rounded border border-line px-1.5 py-0.5 font-sans text-xs text-fg-muted sm:inline">
          Échap
        </kbd>
      </div>

      <div
        role="listbox"
        id={listId}
        aria-label="Résultats"
        className="max-h-[min(60vh,28rem)] overflow-y-auto p-2"
      >
        {sections.map(([group, items], index) => (
          <div key={group} role="group" aria-labelledby={`${id}-g-${index}`} className="py-1">
            <div
              role="presentation"
              id={`${id}-g-${index}`}
              className="px-3 pt-2 pb-1 text-xs font-medium tracking-wide text-fg-muted uppercase"
            >
              {group}
            </div>
            {items.map((option) => {
              const selected = option.id === current?.id;
              return (
                <div
                  key={option.id}
                  id={option.id}
                  role="option"
                  aria-selected={selected}
                  onMouseMove={() => setActive(options.indexOf(option))}
                  onClick={() => go(option)}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 py-2",
                    selected ? "bg-surface-muted" : "",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block truncate text-sm",
                        option.kind === "more" ? "text-fg-muted" : "font-medium text-fg",
                      )}
                    >
                      {option.label}
                    </span>
                    {option.detail ? (
                      <span className="block truncate text-xs text-fg-muted">{option.detail}</span>
                    ) : null}
                  </span>
                  {selected ? (
                    <CornerDownLeft aria-hidden="true" className="size-4 shrink-0 text-fg-muted" />
                  ) : option.kind === "more" ? (
                    <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-fg-muted" />
                  ) : null}
                </div>
              );
            })}
          </div>
        ))}
        {options.length === 0 ||
        (status === "done" && hits === 0 && term.length >= SEARCH_MIN_LENGTH) ? (
          <p className="px-3 py-6 text-center text-sm text-fg-muted">
            {status === "error"
              ? error
              : term.length < SEARCH_MIN_LENGTH
                ? "Saisissez au moins 2 caractères."
                : status === "loading"
                  ? "Recherche…"
                  : `Aucune commande ni aucun produit pour « ${term} ».`}
          </p>
        ) : null}
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <p className="hidden border-t border-line px-4 py-2 text-xs text-fg-muted sm:block">
        ↑ ↓ pour parcourir · Entrée pour ouvrir · Résultats limités à vos droits
      </p>
    </dialog>
  );
}
