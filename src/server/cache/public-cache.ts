import "server-only";

import { unstable_cache, updateTag } from "next/cache";

/** Étiquette de toutes les lectures publiques du catalogue (invalidée par la console). */
export const CATALOG_CACHE_TAG = "catalogue";

/**
 * Durée de vie des lectures publiques en cache (secondes). Courte : la disponibilité affichée
 * suit le stock à une minute près ; les prix et quantités sont de toute façon relus en base
 * au moment de la commande (`place_order`), jamais pris dans ce cache.
 */
export const CATALOG_CACHE_SECONDS = 60;

/**
 * Met en cache (cache de données partagé de Next) une lecture **publique** du catalogue, c'est
 * à dire une requête faite en tant que visiteur anonyme, identique pour tout le monde (D-062).
 * Ne jamais l'utiliser pour une donnée dépendant de l'utilisateur ou d'un droit.
 *
 * Hors du serveur Next (tests Vitest, scripts), aucun cache n'existe : la lecture est faite
 * directement. Les résultats passent par JSON : `revive` restaure les champs non JSON (dates).
 */
export function publicCache<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
  key: string,
  revive: (value: R) => R = (value) => value,
): (...args: A) => Promise<R> {
  const cached = unstable_cache(fn, [key], {
    tags: [CATALOG_CACHE_TAG],
    revalidate: CATALOG_CACHE_SECONDS,
  });
  return async (...args: A) => {
    try {
      return revive(await cached(...args));
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.startsWith("Invariant: incrementalCache missing")
      ) {
        return fn(...args);
      }
      throw error;
    }
  };
}

/** Restaure une date sérialisée en chaîne par le cache. */
export function reviveDate(value: Date | string | null): Date | null {
  return value === null ? null : new Date(value);
}

/**
 * À appeler depuis une Server Action qui modifie le catalogue, les prix ou le stock : la
 * boutique relit la base dès la requête suivante (sans attendre la minute de cache).
 */
export function invalidatePublicCatalog(): void {
  updateTag(CATALOG_CACHE_TAG);
}
