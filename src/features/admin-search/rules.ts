import type { Route } from "next";
import { z } from "zod";

import type { Permission } from "@/server/auth/permissions";

/**
 * Recherche globale de la console (AD-01, D-050). Partagé client/serveur : aucune
 * donnée, seulement les règles. Les raccourcis sont filtrés par permission côté
 * SERVEUR (layout) ; les résultats de données sont relus en base sous l'identité de
 * l'agent (RLS), jamais filtrés par le navigateur.
 */

export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 80;
/** Nombre maximal de résultats par groupe : la palette oriente, la liste filtrée détaille. */
export const SEARCH_GROUP_LIMIT = 5;

export const searchQuerySchema = z
  .string()
  .transform((value) => value.trim().replace(/\s+/g, " "))
  .pipe(z.string().min(SEARCH_MIN_LENGTH).max(SEARCH_MAX_LENGTH));

export interface SearchShortcut {
  key: string;
  label: string;
  hint: string;
  href: Route;
  /** Mots-clés supplémentaires (synonymes métier) pour la correspondance. */
  keywords: string;
  permission: Permission | null;
}

/** Raccourcis de navigation et d'action : uniquement des pages qui existent réellement. */
export const SEARCH_SHORTCUTS: readonly SearchShortcut[] = [
  {
    key: "overview",
    label: "Vue d'ensemble",
    hint: "Tableau de bord",
    href: "/admin",
    keywords: "accueil dashboard tableau de bord",
    permission: null,
  },
  {
    key: "orders",
    label: "Commandes",
    hint: "Toutes les commandes",
    href: "/admin/commandes",
    keywords: "ventes clients livraisons",
    permission: "orders.read",
  },
  {
    key: "orders-confirm",
    label: "Commandes à confirmer",
    hint: "File d'attente",
    href: "/admin/commandes?file=a-confirmer",
    keywords: "nouvelles demandes attente",
    permission: "orders.read",
  },
  {
    key: "orders-mine",
    label: "Mes commandes",
    hint: "Affectées à moi",
    href: "/admin/commandes?suivi=moi",
    keywords: "affectation suivi responsable",
    permission: "orders.read",
  },
  {
    key: "sale",
    label: "Nouvelle vente rapide",
    hint: "Comptoir, téléphone, WhatsApp",
    href: "/admin/vente-rapide",
    keywords: "caisse comptoir encaisser",
    permission: "orders.manage",
  },
  {
    key: "catalog",
    label: "Catalogue",
    hint: "Produits et variantes",
    href: "/admin/catalogue",
    keywords: "produits articles prix",
    permission: "catalog.read",
  },
  {
    key: "catalog-new",
    label: "Nouveau produit",
    hint: "Créer un brouillon",
    href: "/admin/catalogue/nouveau",
    keywords: "ajouter créer article",
    permission: "catalog.write",
  },
  {
    key: "catalog-import",
    label: "Importer le catalogue",
    hint: "Fichier CSV ou Excel",
    href: "/admin/catalogue/import",
    keywords: "import csv excel xlsx fichier",
    permission: "catalog.write",
  },
  {
    key: "catalog-brands",
    label: "Marques",
    hint: "Gestion des marques",
    href: "/admin/catalogue/marques",
    keywords: "marque fabricant",
    permission: "catalog.read",
  },
  {
    key: "catalog-devices",
    label: "Appareils",
    hint: "Modèles pour la compatibilité",
    href: "/admin/catalogue/appareils",
    keywords: "compatibilité modèle téléphone écouteurs",
    permission: "catalog.read",
  },
  {
    key: "stock",
    label: "Stock",
    hint: "Niveaux et ajustements",
    href: "/admin/stock",
    keywords: "inventaire quantités réception",
    permission: "inventory.read",
  },
];

/** Minuscules, sans accents ni ponctuation superflue : « Créer » trouve « creer ». */
export function normalizeForSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Mots normalisés : espaces, apostrophes et ponctuation séparent (« d'ensemble » → d, ensemble). */
function wordsOf(value: string): string[] {
  return normalizeForSearch(value)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/**
 * Chaque mot saisi doit COMMENCER un mot du libellé, de l'indice ou des mots-clés :
 * « air » ne doit pas trouver « Stock » via « inventaire ».
 */
export function matchShortcuts<T extends Pick<SearchShortcut, "label" | "hint" | "keywords">>(
  shortcuts: readonly T[],
  query: string,
): T[] {
  const words = wordsOf(query);
  if (words.length === 0) return [...shortcuts];
  return shortcuts.filter((shortcut) => {
    const vocabulary = wordsOf(`${shortcut.label} ${shortcut.hint} ${shortcut.keywords}`);
    return words.every((word) => vocabulary.some((term) => term.startsWith(word)));
  });
}

export function shortcutsFor(permissions: ReadonlySet<Permission>): SearchShortcut[] {
  return SEARCH_SHORTCUTS.filter((s) => s.permission === null || permissions.has(s.permission));
}

export interface SearchHit {
  id: string;
  title: string;
  detail: string;
  href: Route;
}

export interface SearchGroup {
  key: "orders" | "products";
  label: string;
  hits: SearchHit[];
  /** Lien « voir tous les résultats » vers la liste filtrée, quand il y en a plus. */
  more: Route | null;
}
