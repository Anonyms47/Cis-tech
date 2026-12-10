"use client";

import { useSyncExternalStore } from "react";
import { z } from "zod";

/**
 * Panier et favoris LOCAUX (sans compte, spécification 03 / 05).
 * - Le navigateur ne conserve que des identifiants et des quantités : jamais de prix.
 *   Les prix, totaux et disponibilités sont recalculés côté serveur à chaque affichage.
 * - Synchronisation entre onglets via l'évènement `storage`.
 * - Données corrompues ou altérées : ignorées (validation Zod), jamais exécutées.
 */

export const MAX_LINE_QUANTITY = 20;
export const MAX_CART_LINES = 50;
const MAX_FAVORITES = 100;

const CART_KEY = "cis.cart.v1";
const FAVORITES_KEY = "cis.favorites.v1";

const cartSchema = z
  .array(
    z.object({
      variantId: z.uuid(),
      quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
    }),
  )
  .max(MAX_CART_LINES);
export type CartLine = z.infer<typeof cartSchema>[number];

const favoritesSchema = z.array(z.string().regex(/^[a-z0-9-]{1,120}$/)).max(MAX_FAVORITES);

type Listener = () => void;

function createLocalStore<T>(key: string, schema: z.ZodType<T>, empty: T) {
  const listeners = new Set<Listener>();
  let cache: T | undefined;

  const read = (): T => {
    if (cache !== undefined) return cache;
    if (typeof window === "undefined") return empty;
    try {
      const parsed = schema.safeParse(JSON.parse(window.localStorage.getItem(key) ?? "null"));
      cache = parsed.success ? parsed.data : empty;
    } catch {
      cache = empty;
    }
    return cache;
  };

  const write = (value: T) => {
    cache = value;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Stockage plein ou désactivé (navigation privée) : l'état reste en mémoire.
    }
    for (const l of listeners) l();
  };

  const subscribe = (listener: Listener) => {
    listeners.add(listener);
    const onStorage = (event: StorageEvent) => {
      if (event.key !== key) return;
      cache = undefined;
      listener();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  };

  const useValue = () => useSyncExternalStore(subscribe, read, () => empty);
  /** Vrai une fois l'état local lu (évite d'afficher « panier vide » avant hydratation). */
  const useHydrated = () =>
    useSyncExternalStore(
      subscribe,
      () => true,
      () => false,
    );

  return { read, write, useValue, useHydrated };
}

const EMPTY_CART: CartLine[] = [];
const EMPTY_FAVORITES: string[] = [];

const cartStore = createLocalStore(CART_KEY, cartSchema, EMPTY_CART);
const favoritesStore = createLocalStore(FAVORITES_KEY, favoritesSchema, EMPTY_FAVORITES);

export const useCart = cartStore.useValue;
export const useCartHydrated = cartStore.useHydrated;
export const useFavorites = favoritesStore.useValue;
export const useFavoritesHydrated = favoritesStore.useHydrated;

export function cartCount(lines: readonly CartLine[]): number {
  return lines.reduce((n, l) => n + l.quantity, 0);
}

/** Ajoute (ou cumule) une quantité, plafonnée. Renvoie la quantité effectivement présente. */
export function addToCart(variantId: string, quantity = 1): number {
  const lines = cartStore.read();
  const existing = lines.find((l) => l.variantId === variantId);
  if (!existing && lines.length >= MAX_CART_LINES) return 0;
  const next = Math.min(MAX_LINE_QUANTITY, (existing?.quantity ?? 0) + Math.max(1, quantity));
  cartStore.write(
    existing
      ? lines.map((l) => (l.variantId === variantId ? { ...l, quantity: next } : l))
      : [...lines, { variantId, quantity: next }],
  );
  return next;
}

export function setLineQuantity(variantId: string, quantity: number): void {
  const q = Math.min(MAX_LINE_QUANTITY, Math.max(1, Math.trunc(quantity)));
  cartStore.write(
    cartStore.read().map((l) => (l.variantId === variantId ? { ...l, quantity: q } : l)),
  );
}

/** Retire une ligne et renvoie de quoi l'annuler (toast « Annuler »). */
export function removeLine(variantId: string): () => void {
  const before = cartStore.read();
  const index = before.findIndex((l) => l.variantId === variantId);
  const removed = before[index];
  cartStore.write(before.filter((l) => l.variantId !== variantId));
  return () => {
    if (!removed) return;
    const now = cartStore.read().filter((l) => l.variantId !== variantId);
    now.splice(Math.min(index, now.length), 0, removed);
    cartStore.write(now);
  };
}

export function replaceCart(lines: CartLine[]): void {
  const parsed = cartSchema.safeParse(lines);
  cartStore.write(parsed.success ? parsed.data : EMPTY_CART);
}

export function clearCart(): void {
  cartStore.write(EMPTY_CART);
}

export function toggleFavorite(slug: string): boolean {
  const favorites = favoritesStore.read();
  const isFavorite = favorites.includes(slug);
  favoritesStore.write(
    isFavorite ? favorites.filter((s) => s !== slug) : [slug, ...favorites].slice(0, MAX_FAVORITES),
  );
  return !isFavorite;
}

export function clearFavorites(): void {
  favoritesStore.write(EMPTY_FAVORITES);
}
