"use client";

import { Heart } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { ProductCard } from "@/components/commerce/product-card";
import { buttonStyles } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { favoriteProductsAction } from "@/features/catalog/actions";
import type { ProductCard as ProductCardData } from "@/features/catalog/types";
import { clearFavorites, useFavorites, useFavoritesHydrated } from "@/features/cart/store";

type Loaded = { key: string; products: ProductCardData[] | null; error: string | null };

/** Favoris locaux (sans compte) : identifiants dans le navigateur, cartes relues côté serveur. */
export function FavoritesView() {
  const slugs = useFavorites();
  const hydrated = useFavoritesHydrated();
  const key = slugs.join(",");
  const [loaded, setLoaded] = useState<Loaded>({ key: "", products: null, error: null });
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!hydrated || key === "") return;
    let cancelled = false;
    void favoriteProductsAction(key.split(",")).then(
      (result) => {
        if (cancelled) return;
        setLoaded(
          result.ok
            ? { key, products: result.products, error: null }
            : { key, products: null, error: result.message },
        );
      },
      () => !cancelled && setLoaded({ key, products: null, error: "Connexion impossible." }),
    );
    return () => {
      cancelled = true;
    };
  }, [key, hydrated]);

  if (hydrated && slugs.length === 0) {
    return (
      <div className="chamfer flex flex-col items-start gap-5 bg-surface-muted p-8 sm:p-12">
        <Heart aria-hidden="true" className="size-8 text-fg-muted" />
        <div className="flex flex-col gap-2">
          <h2 className="font-display text-2xl font-semibold">Aucun favori pour l&apos;instant</h2>
          <p className="max-w-prose text-fg-muted">
            Touche le cœur d&apos;un produit pour le retrouver ici. Tes favoris restent sur cet
            appareil, sans compte.
          </p>
        </div>
        <Link href="/boutique" className={buttonStyles({})}>
          Parcourir la boutique
        </Link>
      </div>
    );
  }

  const current = loaded.key === key ? loaded : null;
  // Favoris retirés du catalogue : ignorés à l'affichage (et signalés).
  const missing = current?.products ? slugs.length - current.products.length : 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-fg-muted" aria-live="polite">
          {slugs.length} favori{slugs.length > 1 ? "s" : ""} sur cet appareil
          {missing > 0 ? ` · ${missing} plus au catalogue` : ""}
        </p>
        {confirming ? (
          <div
            className="flex items-center gap-3 text-sm"
            role="group"
            aria-label="Confirmer la suppression"
          >
            <span>Tout retirer ?</span>
            <button
              type="button"
              className={buttonStyles({ variant: "danger", size: "sm" })}
              onClick={() => {
                clearFavorites();
                setConfirming(false);
              }}
            >
              Oui, tout retirer
            </button>
            <button
              type="button"
              className={buttonStyles({ variant: "ghost", size: "sm" })}
              onClick={() => setConfirming(false)}
            >
              Annuler
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={buttonStyles({ variant: "ghost", size: "sm" })}
            onClick={() => setConfirming(true)}
          >
            Tout retirer
          </button>
        )}
      </div>
      {current?.error ? (
        <p role="alert" className="border-l-2 border-danger bg-surface-muted p-4 text-sm">
          {current.error}
        </p>
      ) : null}
      <ul
        className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 xl:grid-cols-4"
        data-testid="favorites-grid"
      >
        {current?.products
          ? current.products.map((product) => (
              <li key={product.id}>
                <ProductCard product={product} />
              </li>
            ))
          : Array.from({ length: Math.min(4, Math.max(1, slugs.length)) }, (_, i) => (
              <li key={i} aria-hidden="true">
                <Skeleton className="aspect-[4/5] w-full" />
              </li>
            ))}
      </ul>
    </div>
  );
}
