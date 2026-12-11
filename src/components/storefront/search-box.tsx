"use client";

import { Search, X } from "lucide-react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { photoSource } from "@/features/catalog/media/source";
import { cn } from "@/lib/utils/cn";

type Suggestion = {
  slug: string;
  name: string;
  category: string | null;
  price: string;
  image: { src: string; width: number; height: number } | null;
};

/**
 * Recherche avec suggestions (combobox ARIA 1.2). Requêtes temporisées (180 ms) et
 * annulées si obsolètes. Sans JavaScript, le formulaire GET mène à /boutique?q=…
 */
export function SearchBox({ id }: { id: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [value, setValue] = useState(() => params.get("q") ?? "");
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const listId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const term = value.trim();
    if (term.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setStatus("loading");
      try {
        const res = await fetch(`/api/recherche?q=${encodeURIComponent(term)}`, {
          signal: controller.signal,
          headers: { accept: "application/json" },
        });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { items: Suggestion[] };
        setItems(data.items);
        setActive(-1);
        setStatus("done");
      } catch (error) {
        if ((error as Error).name !== "AbortError") setStatus("error");
      }
    }, 180);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [value]);

  useEffect(() => {
    const onPointer = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, []);

  const submit = (term: string) => {
    setOpen(false);
    const q = term.trim();
    router.push(q ? `/boutique?q=${encodeURIComponent(q)}` : "/boutique");
  };

  // Sous 2 caractères, aucune requête : la liste reste fermée (pas d'état à réinitialiser).
  const showList = open && value.trim().length >= 2 && status !== "idle";
  const optionId = (i: number) => `${listId}-opt-${i}`;

  return (
    <div ref={wrapperRef} className="relative">
      <form
        role="search"
        action="/boutique"
        onSubmit={(event) => {
          event.preventDefault();
          const chosen = active >= 0 ? items[active] : undefined;
          if (chosen) router.push(`/produits/${chosen.slug}`);
          else submit(value);
        }}
      >
        <label htmlFor={id} className="sr-only">
          Rechercher un produit
        </label>
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-fg-subtle"
          />
          <input
            id={id}
            name="q"
            type="search"
            value={value}
            autoComplete="off"
            enterKeyHint="search"
            placeholder="AirPods, powerbank, trépied…"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showList}
            aria-controls={listId}
            aria-activedescendant={showList && active >= 0 ? optionId(active) : undefined}
            onChange={(event) => {
              setValue(event.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setOpen(true);
                setActive((i) => Math.min(items.length - 1, i + 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((i) => Math.max(-1, i - 1));
              } else if (event.key === "Escape") {
                if (showList) setOpen(false);
                else setValue("");
              }
            }}
            className="h-11 w-full rounded-full border border-line-strong bg-surface pr-11 pl-10 text-[16px] placeholder:text-fg-subtle focus-visible:border-fg focus-visible:outline-offset-1 md:text-sm [&::-webkit-search-cancel-button]:appearance-none"
          />
          {value ? (
            <button
              type="button"
              onClick={() => {
                setValue("");
                document.getElementById(id)?.focus();
              }}
              className="absolute top-1/2 right-1 grid size-9 -translate-y-1/2 place-items-center rounded-full text-fg-subtle hover:text-fg"
              aria-label="Effacer la recherche"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          ) : null}
        </div>
      </form>
      <div
        className={cn(
          "absolute inset-x-0 top-[calc(100%+6px)] z-[var(--z-drawer)] overflow-hidden rounded-lg border border-line bg-surface shadow-lg",
          !showList && "hidden",
        )}
      >
        <ul
          id={listId}
          role="listbox"
          aria-label="Suggestions"
          className="max-h-[60dvh] overflow-y-auto py-1"
        >
          {items.map((item, i) => (
            <li
              key={item.slug}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => router.push(`/produits/${item.slug}`)}
              className="flex cursor-pointer items-center gap-3 px-3 py-2 aria-selected:bg-surface-muted"
            >
              <span className="chamfer chamfer-sm grid size-11 shrink-0 place-items-center bg-surface-muted">
                {item.image ? (
                  <Image
                    {...photoSource(item.image.src, "44px")}
                    alt=""
                    width={item.image.width}
                    height={item.image.height}
                    sizes="44px"
                    className="packshot size-full object-contain p-1"
                  />
                ) : null}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{item.name}</span>
                {item.category ? (
                  <span className="truncate text-xs text-fg-subtle">{item.category}</span>
                ) : null}
              </span>
              <span className="tabular shrink-0 text-sm font-semibold">{item.price}</span>
            </li>
          ))}
        </ul>
        <div className="border-t border-line px-3 py-2 text-xs text-fg-muted" aria-live="polite">
          {status === "loading" && items.length === 0 ? "Recherche…" : null}
          {status === "error"
            ? "Suggestions indisponibles. Appuyez sur Entrée pour chercher."
            : null}
          {status === "done" && items.length === 0
            ? "Aucune suggestion. Essayez un autre mot."
            : null}
          {status === "done" && items.length > 0 ? (
            <button
              type="button"
              className="font-semibold text-fg underline-offset-4 hover:underline"
              onClick={() => submit(value)}
            >
              Voir tous les résultats pour « {value.trim()} »
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
