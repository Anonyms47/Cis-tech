import { parseXofInput } from "../admin-rules";

import {
  CLEAR_TOKEN,
  type ColumnMapping,
  IMPORT_FIELD_INFO,
  type ImportField,
  normalizeHeader,
} from "./format";

/**
 * Import du catalogue (AD-02, D-051) — validation et plan, sans accès aux données : le
 * serveur fournit l'instantané du catalogue, ce module décide ligne par ligne. Les
 * fonctions SQL `catalog_*` revérifient chaque règle à l'application.
 */

export interface SnapshotVariant {
  variantId: string;
  sku: string;
  name: string;
  price: number;
  compareAt: number | null;
  status: "active" | "archived" | "draft";
  productId: string;
}

export interface SnapshotProduct {
  id: string;
  version: number;
  status: "active" | "draft" | "archived";
  name: string;
  categoryId: string | null;
  shortDescription: string | null;
  description: string | null;
  warrantyMonths: number | null;
  observed: boolean;
}

export interface SnapshotCategory {
  id: string;
  slug: string;
  name: string;
  isLeaf: boolean;
}

export interface CatalogSnapshot {
  variants: ReadonlyMap<string, SnapshotVariant>;
  products: ReadonlyMap<string, SnapshotProduct>;
  categories: readonly SnapshotCategory[];
}

export type RowAction = "create" | "update" | "unchanged" | "reject";

export interface RowChange {
  field: ImportField;
  from: string | null;
  to: string | null;
}

export interface PlanRow {
  /** Numéro de ligne dans le fichier (l'en-tête est la ligne 1). */
  line: number;
  sku: string | null;
  product: string | null;
  action: RowAction;
  changes: RowChange[];
  errors: { field: ImportField | null; message: string }[];
  warnings: string[];
}

interface ProductPayload {
  name: string;
  category_id: string | null;
  short_description: string | null;
  description: string | null;
  warranty_months: number | null;
}

interface VariantPayload {
  name: string;
  price_xof: number;
  compare_at_price_xof: number | null;
  status: "active" | "archived";
  sku?: string | null;
}

export type ImportOperation =
  | {
      kind: "create";
      lines: number[];
      product: ProductPayload;
      variants: VariantPayload[];
    }
  | {
      kind: "update";
      lines: number[];
      productId: string;
      expectedVersion: number;
      product: ProductPayload | null;
      variants: { variantId: string; payload: VariantPayload }[];
    };

export interface ImportPlan {
  rows: PlanRow[];
  operations: ImportOperation[];
  counts: Record<RowAction, number>;
}

const SKU_PATTERN = /^[A-Z0-9][A-Z0-9._-]{1,63}$/;
const MAX_LENGTH: Partial<Record<ImportField, number>> = {
  produit: 200,
  variante: 120,
  accroche: 400,
  description: 8000,
};
const PRICE_ALERT_RATIO = 0.3;

type Cells = Partial<Record<ImportField, string>>;

function cellsOf(row: readonly string[], mapping: ColumnMapping): Cells {
  const cells: Cells = {};
  for (const [field, index] of Object.entries(mapping) as [ImportField, number][]) {
    const value = (row[index] ?? "").trim();
    if (value !== "") cells[field] = value;
  }
  return cells;
}

const fmt = (n: number | null) =>
  n === null ? null : new Intl.NumberFormat("fr-FR").format(n).replace(/ | /g, " ");

interface ParsedRow {
  line: number;
  cells: Cells;
  sku: string | null;
  price: number | null;
  compareAt: number | null | undefined; // undefined : non fourni ; null : AUCUN
  categoryId: string | null | undefined;
  warranty: number | null | undefined;
  status: "active" | "archived" | undefined;
  errors: PlanRow["errors"];
}

function parseRow(
  line: number,
  row: readonly string[],
  mapping: ColumnMapping,
  categories: readonly SnapshotCategory[],
): ParsedRow {
  const cells = cellsOf(row, mapping);
  const errors: PlanRow["errors"] = [];
  const error = (field: ImportField, message: string) => errors.push({ field, message });

  for (const [field, max] of Object.entries(MAX_LENGTH) as [ImportField, number][]) {
    const value = cells[field];
    if (value !== undefined && value.length > max) {
      error(field, `${IMPORT_FIELD_INFO[field].label} : ${max} caractères au plus.`);
    }
  }
  for (const value of Object.values(cells)) {
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) {
      errors.push({ field: null, message: "Caractère de contrôle interdit dans la ligne." });
      break;
    }
  }

  let sku: string | null = null;
  if (cells.sku !== undefined) {
    sku = cells.sku.toUpperCase();
    if (!SKU_PATTERN.test(sku)) error("sku", "SKU invalide (lettres, chiffres, . _ -).");
  }

  let price: number | null = null;
  if (cells.prix !== undefined) {
    price = parseXofInput(cells.prix);
    if (price === null || price <= 0) {
      error("prix", "Prix invalide : nombre entier de F CFA, sans décimale.");
      price = null;
    }
  }

  let compareAt: number | null | undefined;
  if (cells.prixBarre !== undefined) {
    if (normalizeHeader(cells.prixBarre) === normalizeHeader(CLEAR_TOKEN)) compareAt = null;
    else {
      const parsed = parseXofInput(cells.prixBarre);
      if (parsed === null || parsed <= 0) error("prixBarre", "Prix barré invalide.");
      else compareAt = parsed;
    }
  }

  let categoryId: string | null | undefined;
  if (cells.categorie !== undefined) {
    const key = normalizeHeader(cells.categorie);
    const matches = categories.filter(
      (c) => normalizeHeader(c.slug) === key || normalizeHeader(c.name) === key,
    );
    const leaves = matches.filter((c) => c.isLeaf);
    if (leaves.length === 1) categoryId = leaves[0]?.id ?? null;
    else if (leaves.length > 1) {
      error("categorie", "Catégorie ambiguë : indiquez son identifiant (slug).");
    } else if (matches.length > 0) {
      error("categorie", "Choisissez une catégorie, pas un univers.");
    } else error("categorie", "Catégorie inconnue.");
  }

  let warranty: number | null | undefined;
  if (cells.garantie !== undefined) {
    const n = /^\d{1,3}$/.test(cells.garantie) ? Number(cells.garantie) : NaN;
    if (!Number.isInteger(n) || n > 120) error("garantie", "Garantie : entier de 0 à 120 mois.");
    else warranty = n;
  }

  let status: "active" | "archived" | undefined;
  if (cells.statut !== undefined) {
    const key = normalizeHeader(cells.statut);
    if (key === "active" || key === "actif") status = "active";
    else if (key === "archivee" || key === "archive" || key === "archived") status = "archived";
    else error("statut", "Statut : active ou archivee.");
  }

  return { line, cells, sku, price, compareAt, categoryId, warranty, status, errors };
}

function emptyRow(parsed: ParsedRow): PlanRow {
  return {
    line: parsed.line,
    sku: parsed.sku,
    product: parsed.cells.produit ?? null,
    action: "reject",
    changes: [],
    errors: [...parsed.errors],
    warnings: [],
  };
}

/**
 * Calcule le plan d'import : `rows` contient les lignes de données (sans l'en-tête),
 * `firstLine` le numéro de fichier de la première d'entre elles.
 */
export function buildImportPlan(
  rows: readonly (readonly string[])[],
  mapping: ColumnMapping,
  snapshot: CatalogSnapshot,
  firstLine = 2,
): ImportPlan {
  const parsed = rows.map((row, i) => parseRow(firstLine + i, row, mapping, snapshot.categories));
  const planRows = parsed.map(emptyRow);
  const reject = (i: number, field: ImportField | null, message: string) =>
    planRows[i]?.errors.push({ field, message });

  // 1. SKU en double dans le fichier : la première occurrence garde la priorité.
  const seen = new Map<string, number>();
  parsed.forEach((p, i) => {
    if (!p.sku) return;
    const first = seen.get(p.sku);
    if (first === undefined) seen.set(p.sku, p.line);
    else reject(i, "sku", `SKU en double : déjà à la ligne ${first}.`);
  });

  // 2. Classement : mise à jour (SKU connu) ou création (SKU vide ou inconnu).
  const updates = new Map<string, number[]>(); // productId -> index de lignes
  const creations = new Map<string, number[]>(); // nom normalisé -> index de lignes
  const existingNames = new Set(
    [...snapshot.products.values()].map((p) => normalizeHeader(p.name)),
  );
  parsed.forEach((p, i) => {
    const row = planRows[i];
    if (!row || row.errors.length > 0) return;
    const known = p.sku ? snapshot.variants.get(p.sku) : undefined;
    if (known) {
      const product = snapshot.products.get(known.productId);
      if (product?.status === "archived") {
        reject(i, null, "Produit archivé : le restaurer en brouillon avant de l'importer.");
        return;
      }
      updates.set(known.productId, [...(updates.get(known.productId) ?? []), i]);
      return;
    }
    if (!p.cells.produit) reject(i, "produit", "Nom du produit obligatoire pour une création.");
    if (p.price === null) reject(i, "prix", "Prix obligatoire pour une création.");
    if (p.compareAt !== undefined && p.compareAt !== null && p.price !== null) {
      if (p.compareAt <= p.price) reject(i, "prixBarre", "Le prix barré doit dépasser le prix.");
    }
    if (row.errors.length > 0) return;
    const key = normalizeHeader(p.cells.produit ?? "");
    creations.set(key, [...(creations.get(key) ?? []), i]);
    if (existingNames.has(key)) {
      row.warnings.push(
        "Un produit existant porte ce nom : un produit distinct sera créé, sans fusion.",
      );
    }
  });

  const operations: ImportOperation[] = [];

  /** Valeur commune d'un champ produit sur plusieurs lignes ; conflit → lignes rejetées. */
  function agreed<T>(indexes: number[], pick: (p: ParsedRow) => T | undefined, field: ImportField) {
    let value: T | undefined;
    let line = 0;
    for (const i of indexes) {
      const v = parsed[i] ? pick(parsed[i]) : undefined;
      if (v === undefined) continue;
      if (value === undefined) {
        value = v;
        line = parsed[i]?.line ?? 0;
      } else if (v !== value) {
        for (const j of indexes) {
          reject(
            j,
            field,
            `${IMPORT_FIELD_INFO[field].label} différent(e) pour le même produit (ligne ${line}).`,
          );
        }
        return { conflict: true as const };
      }
    }
    return { conflict: false as const, value };
  }

  // 3. Créations : un produit par nom, une variante par ligne.
  for (const indexes of creations.values()) {
    // Regroupées par nom normalisé : l'écriture de la première ligne fait foi.
    const name = { conflict: false as const, value: parsed[indexes[0] ?? -1]?.cells.produit };
    const category = agreed(indexes, (p) => p.categoryId ?? undefined, "categorie");
    const short = agreed(indexes, (p) => p.cells.accroche, "accroche");
    const long = agreed(indexes, (p) => p.cells.description, "description");
    const warranty = agreed(indexes, (p) => p.warranty ?? undefined, "garantie");
    if ([name, category, short, long, warranty].some((r) => r.conflict)) continue;
    const variantNames = new Set<string>();
    const variants: VariantPayload[] = [];
    for (const i of indexes) {
      const p = parsed[i];
      const row = planRows[i];
      if (!p || !row || p.price === null) continue;
      const variantName = p.cells.variante ?? "Standard";
      if (variantNames.has(normalizeHeader(variantName))) {
        reject(i, "variante", `Variante « ${variantName} » en double pour ce produit.`);
        continue;
      }
      variantNames.add(normalizeHeader(variantName));
      variants.push({
        name: variantName,
        price_xof: p.price,
        compare_at_price_xof: p.compareAt ?? null,
        status: p.status ?? "active",
        sku: p.sku,
      });
      row.action = "create";
      row.changes = (
        [
          ["prix", fmt(p.price)],
          ["prixBarre", fmt(p.compareAt ?? null)],
          ["variante", variantName],
          ["statut", p.status === "archived" ? "archivée" : null],
        ] as const
      )
        .filter(([, to]) => to !== null)
        .map(([field, to]) => ({ field, from: null, to }));
    }
    const created = indexes.filter((i) => planRows[i]?.action === "create");
    if (created.length === 0 || name.value === undefined) continue;
    operations.push({
      kind: "create",
      lines: created.map((i) => parsed[i]?.line ?? 0),
      product: {
        name: name.value,
        category_id: category.value ?? null,
        short_description: short.value ?? null,
        description: long.value ?? null,
        warranty_months: warranty.value ?? null,
      },
      variants,
    });
  }

  // 4. Mises à jour, regroupées par produit (verrou de version du produit).
  for (const [productId, indexes] of updates) {
    const product = snapshot.products.get(productId);
    if (!product) continue;
    const name = agreed(indexes, (p) => p.cells.produit, "produit");
    const category = agreed(indexes, (p) => p.categoryId ?? undefined, "categorie");
    const short = agreed(indexes, (p) => p.cells.accroche, "accroche");
    const long = agreed(indexes, (p) => p.cells.description, "description");
    const warranty = agreed(indexes, (p) => p.warranty ?? undefined, "garantie");
    if ([name, category, short, long, warranty].some((r) => r.conflict)) continue;

    const productChanges: RowChange[] = [];
    const next: ProductPayload = {
      name: product.name,
      category_id: product.categoryId,
      short_description: product.shortDescription,
      description: product.description,
      warranty_months: product.warrantyMonths,
    };
    if (name.value !== undefined && name.value !== product.name) {
      next.name = name.value;
      productChanges.push({ field: "produit", from: product.name, to: name.value });
    }
    if (category.value !== undefined && category.value !== product.categoryId) {
      next.category_id = category.value;
      const label = (id: string | null) =>
        snapshot.categories.find((c) => c.id === id)?.name ?? null;
      productChanges.push({
        field: "categorie",
        from: label(product.categoryId),
        to: label(category.value),
      });
    }
    if (short.value !== undefined && short.value !== product.shortDescription) {
      next.short_description = short.value;
      productChanges.push({ field: "accroche", from: product.shortDescription, to: short.value });
    }
    if (long.value !== undefined && long.value !== product.description) {
      next.description = long.value;
      productChanges.push({ field: "description", from: "(texte actuel)", to: "(nouveau texte)" });
    }
    if (warranty.value !== undefined && warranty.value !== product.warrantyMonths) {
      next.warranty_months = warranty.value;
      productChanges.push({
        field: "garantie",
        from: product.warrantyMonths === null ? null : `${product.warrantyMonths} mois`,
        to: `${warranty.value} mois`,
      });
    }

    const variantOps: { variantId: string; payload: VariantPayload }[] = [];
    const finalStatus = new Map<string, string>();
    for (const v of snapshot.variants.values()) {
      if (v.productId === productId) finalStatus.set(v.variantId, v.status);
    }
    for (const i of indexes) {
      const p = parsed[i];
      const row = planRows[i];
      const current = p?.sku ? snapshot.variants.get(p.sku) : undefined;
      if (!p || !row || !current) continue;
      const changes: RowChange[] = [];
      const price = p.price ?? current.price;
      const compareAt = p.compareAt === undefined ? current.compareAt : p.compareAt;
      if (compareAt !== null && compareAt <= price) {
        reject(i, "prixBarre", "Le prix barré doit dépasser le prix.");
        continue;
      }
      const payload: VariantPayload = {
        name: p.cells.variante ?? current.name,
        price_xof: price,
        compare_at_price_xof: compareAt,
        status: p.status ?? (current.status === "archived" ? "archived" : "active"),
      };
      if (price !== current.price) {
        changes.push({ field: "prix", from: fmt(current.price), to: fmt(price) });
        const ratio = Math.abs(price - current.price) / current.price;
        if (ratio >= PRICE_ALERT_RATIO) {
          const sign = price > current.price ? "+" : "−";
          row.warnings.push(`Variation de prix importante (${sign}${Math.round(ratio * 100)} %).`);
        }
        if (product.observed) {
          row.warnings.push(
            "Prix relevé sur le site officiel : il sera affiché comme modifié par l'équipe.",
          );
        }
      }
      if (compareAt !== current.compareAt) {
        changes.push({ field: "prixBarre", from: fmt(current.compareAt), to: fmt(compareAt) });
      }
      if (payload.name !== current.name) {
        changes.push({ field: "variante", from: current.name, to: payload.name });
      }
      if (payload.status !== current.status) {
        changes.push({
          field: "statut",
          from: current.status === "archived" ? "archivée" : "active",
          to: payload.status === "archived" ? "archivée" : "active",
        });
      }
      finalStatus.set(current.variantId, payload.status);
      if (changes.length > 0) variantOps.push({ variantId: current.variantId, payload });
      row.changes = changes;
      row.action = changes.length > 0 ? "update" : "unchanged";
    }
    // Les changements du produit s'affichent sur sa première ligne retenue.
    const carrier = indexes.find((i) => planRows[i] && planRows[i].errors.length === 0);
    const carrierRow = carrier === undefined ? undefined : planRows[carrier];
    if (productChanges.length > 0 && carrierRow) {
      carrierRow.changes = [...productChanges, ...carrierRow.changes];
      carrierRow.action = "update";
    }

    if (product.status === "active" && ![...finalStatus.values()].some((s) => s === "active")) {
      for (const i of indexes) {
        reject(i, "statut", "Un produit publié doit garder au moins une variante active.");
      }
      continue;
    }
    const kept = indexes.filter((i) => planRows[i]?.action === "update");
    if (kept.length === 0) continue;
    operations.push({
      kind: "update",
      lines: kept.map((i) => parsed[i]?.line ?? 0),
      productId,
      expectedVersion: product.version,
      product: productChanges.length > 0 ? next : null,
      variants: variantOps,
    });
  }

  for (const row of planRows) if (row.errors.length > 0) row.action = "reject";
  // Une ligne rejetée ne doit laisser aucune opération partielle de son produit.
  const rejectedLines = new Set(planRows.filter((r) => r.action === "reject").map((r) => r.line));
  const safeOperations = operations.filter((op) => !op.lines.some((l) => rejectedLines.has(l)));
  for (const op of operations) {
    if (safeOperations.includes(op)) continue;
    for (const row of planRows) {
      if (op.lines.includes(row.line) && row.action !== "reject") {
        row.action = "reject";
        row.errors.push({ field: null, message: "Une autre ligne du même produit est rejetée." });
      }
    }
  }

  const counts: Record<RowAction, number> = { create: 0, update: 0, unchanged: 0, reject: 0 };
  for (const row of planRows) counts[row.action] += 1;
  return { rows: planRows, operations: safeOperations, counts };
}
