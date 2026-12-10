import "server-only";

import {
  listDeviceModels,
  listProducts,
  listProductsForDevice,
} from "@/features/catalog/server/catalog";
import type { ProductCard } from "@/features/catalog/types";

import { NEEDS, type NeedSlug } from "../engine";

/** Tous les produits publiés d'un univers (le Finder ne pagine pas ses candidats). */
async function universeProducts(universe: string): Promise<ProductCard[]> {
  const all: ProductCard[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const listing = await listProducts({ universe, sort: "prix-croissant", page });
    all.push(...listing.items);
    if (all.length >= listing.total || listing.items.length === 0) break;
  }
  return all;
}

/**
 * Candidats d'un besoin. « Protéger » ajoute aux coques de l'univers Coques les produits
 * que le site source range dans « Accessoires » mais nomme lui-même « Coque … »
 * (coques AirPods) : règle fondée sur le libellé source, documentée, sans déduction.
 */
export async function needCandidates(need: NeedSlug): Promise<ProductCard[]> {
  const definition = NEEDS.find((n) => n.slug === need);
  if (!definition) return [];
  const base = await universeProducts(definition.universe);
  if (need !== "coques") return base;
  const extra = (await universeProducts("accessoires")).filter((p) => /^coque\b/i.test(p.name));
  return [...base, ...extra.filter((p) => !base.some((b) => b.id === p.id))];
}

/** Appareils proposés : seulement ceux ayant des candidats déclarés compatibles. */
export async function devicesForNeed(need: NeedSlug, candidates: ProductCard[]) {
  if (!NEEDS.find((n) => n.slug === need)?.askDevice) return [];
  const devices = await listDeviceModels();
  const ids = new Set(candidates.map((p) => p.id));
  const withProducts = await Promise.all(
    devices.map(async (device) => ({
      device,
      products: (await listProductsForDevice(device.slug)).filter((p) => ids.has(p.id)),
    })),
  );
  return withProducts.filter((d) => d.products.length > 0);
}
