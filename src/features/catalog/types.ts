import type { Xof } from "@/lib/commerce/money";

export const CATALOG_PAGE_SIZE = 24;

export const SORT_OPTIONS = [
  { value: "selection", label: "Sélection" },
  { value: "pertinence", label: "Pertinence" },
  { value: "prix-croissant", label: "Prix croissant" },
  { value: "prix-decroissant", label: "Prix décroissant" },
  { value: "nouveautes", label: "Ajouts récents" },
  { value: "nom", label: "Nom (A → Z)" },
] as const;
export type SortValue = (typeof SORT_OPTIONS)[number]["value"];

export interface CatalogQuery {
  q?: string | undefined;
  universe?: string | undefined;
  category?: string | undefined;
  minPrice?: number | undefined;
  maxPrice?: number | undefined;
  sort?: SortValue | undefined;
  page?: number | undefined;
}

/**
 * Disponibilité PUBLIQUE : un état, jamais une quantité.
 * `unknown` : la source n'en publie pas. `simulated` : niveau issu des données de démonstration.
 */
export interface Availability {
  state: "in_stock" | "low_stock" | "out_of_stock" | "unknown";
  simulated: boolean;
}

export interface ProductImage {
  /** packshot : fond clair, fondu dans la plaque ; scene : photo en situation, plein cadre. */
  presentation: "packshot" | "scene";
  src: string;
  alt: string;
  width: number;
  height: number;
  /** Photo téléversée en démonstration : fictive, signalée comme telle (D-055). */
  isDemo?: boolean;
}

export interface ProductCard {
  id: string;
  slug: string;
  name: string;
  categoryName: string | null;
  categorySlug: string | null;
  universeSlug: string | null;
  priceMin: Xof;
  priceMax: Xof;
  variantCount: number;
  defaultVariantId: string;
  image: ProductImage | null;
  availability: Availability;
  /** Produit fictif créé dans la console de démonstration (jamais un produit de CIS-TECH). */
  isDemo: boolean;
}

export interface ProductVariant {
  id: string;
  sku: string;
  name: string;
  options: Record<string, string>;
  price: Xof;
  compareAt: Xof | undefined;
  isDefault: boolean;
  availability: Availability;
}

export interface ProductDetail extends ProductCard {
  description: string | null;
  /** null = non communiquée par CIS-TECH (jamais présumée). */
  warrantyMonths: number | null;
  /** Marque associée par l'équipe (aucune n'est relevée sur le site officiel). */
  brand: { name: string; isDemo: boolean } | null;
  variants: ProductVariant[];
  images: (ProductImage & { variantId: string | null })[];
  /**
   * Compatibilités connues (aucune ligne = inconnu, jamais déduit). `basis` : déclaration du
   * vendeur relevée sur le site officiel (non testée) ou vérification de l'équipe (preuve
   * décrite) ; `isDemo` : vérification fictive de démonstration.
   */
  compatibility: {
    device: string;
    status: "confirmed" | "incompatible" | "unknown";
    evidence: string;
    basis: "vendor_listing" | "staff_verified";
    isDemo: boolean;
  }[];
  /**
   * Relevé sur le site officiel. `editedFields` : champs relevés puis modifiés par l'équipe
   * (clés de provenance : name, priceXOF, description, category, warranty, variants) ; ils ne
   * sont plus présentés comme relevés.
   */
  source: { url: string; observedAt: Date; editedFields: string[] } | null;
}

export interface CategoryNode {
  slug: string;
  name: string;
  productCount: number;
  children: CategoryNode[];
}

export interface CollectionSummary {
  slug: string;
  name: string;
  description: string | null;
  productCount: number;
  image: ProductImage | null;
}

export interface ProductListing {
  items: ProductCard[];
  total: number;
  page: number;
  pageCount: number;
}
