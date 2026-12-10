"use client";

import { Heart } from "lucide-react";

import { toggleFavorite, useFavorites, useFavoritesHydrated } from "@/features/cart/store";
import { cn } from "@/lib/utils/cn";

/** Favori local (sans compte). Bouton à bascule : `aria-pressed` reflète l'état réel. */
export function FavoriteButton({
  slug,
  name,
  className,
  withLabel = false,
}: {
  slug: string;
  name: string;
  className?: string;
  withLabel?: boolean;
}) {
  const favorites = useFavorites();
  const hydrated = useFavoritesHydrated();
  const active = favorites.includes(slug);
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={
        withLabel
          ? undefined
          : active
            ? `Retirer ${name} des favoris`
            : `Ajouter ${name} aux favoris`
      }
      disabled={!hydrated}
      onClick={() => toggleFavorite(slug)}
      className={cn(
        "tap-target inline-flex items-center justify-center gap-2 rounded-full text-fg transition-colors duration-150",
        withLabel
          ? "h-11 border border-line-strong px-4 text-sm font-medium hover:border-fg"
          : "bg-surface/90 hover:bg-surface",
        className,
      )}
    >
      <Heart
        aria-hidden="true"
        className={cn("size-[18px] transition-transform duration-150", active && "fill-current")}
        strokeWidth={1.75}
      />
      {withLabel ? (active ? "Dans vos favoris" : "Ajouter aux favoris") : null}
    </button>
  );
}
