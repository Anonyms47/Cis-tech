/**
 * Import du catalogue (AD-02, D-051) — format de fichier, partagé client/serveur.
 * Une ligne = une variante, identifiée par son SKU. Cellule vide = « ne rien changer » :
 * jamais d'écrasement silencieux par du vide ; pour retirer un prix barré, écrire AUCUN.
 */

export const IMPORT_FIELDS = [
  "sku",
  "produit",
  "variante",
  "prix",
  "prixBarre",
  "categorie",
  "accroche",
  "description",
  "garantie",
  "statut",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export const IMPORT_FIELD_INFO: Record<
  ImportField,
  { header: string; label: string; help: string; aliases: readonly string[] }
> = {
  sku: {
    header: "sku",
    label: "SKU",
    help: "Identifiant de la variante. Connu : mise à jour. Vide ou inconnu : création.",
    aliases: ["reference", "ref", "code", "code article"],
  },
  produit: {
    header: "produit",
    label: "Nom du produit",
    help: "Obligatoire pour une création. Les lignes de même nom forment un seul produit.",
    aliases: ["nom", "nom produit", "nom du produit", "designation", "article", "name"],
  },
  variante: {
    header: "variante",
    label: "Nom de la variante",
    help: "Couleur, capacité… « Standard » par défaut à la création.",
    aliases: ["declinaison", "couleur", "option", "variant"],
  },
  prix: {
    header: "prix_xof",
    label: "Prix (F CFA)",
    help: "Entier en F CFA, sans décimale. Obligatoire pour une création.",
    aliases: ["prix", "prix fcfa", "prix cfa", "prix de vente", "price"],
  },
  prixBarre: {
    header: "prix_barre_xof",
    label: "Prix barré (F CFA)",
    help: "Supérieur au prix. AUCUN pour le retirer.",
    aliases: ["prix barre", "ancien prix", "prix avant remise", "compare at price"],
  },
  categorie: {
    header: "categorie",
    label: "Catégorie",
    help: "Nom ou identifiant d'une catégorie existante (pas un univers).",
    aliases: ["category", "rayon", "famille"],
  },
  accroche: {
    header: "accroche",
    label: "Accroche",
    help: "Description courte (400 caractères au plus).",
    aliases: ["description courte", "resume", "short description"],
  },
  description: {
    header: "description",
    label: "Description",
    help: "Texte complet (8 000 caractères au plus).",
    aliases: ["description longue", "details"],
  },
  garantie: {
    header: "garantie_mois",
    label: "Garantie (mois)",
    help: "Entier de 0 à 120. Ne l'indiquer que si elle est réellement connue.",
    aliases: ["garantie", "warranty"],
  },
  statut: {
    header: "statut_variante",
    label: "Statut de la variante",
    help: "active ou archivee. Les produits créés restent en brouillon.",
    aliases: ["statut", "status", "etat"],
  },
};

/** Limites du fichier : au-delà, l'import est refusé avant toute analyse. */
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 1000;
/** Taille décompressée maximale d'un XLSX (protection contre les archives piégées). */
export const IMPORT_MAX_UNZIPPED_BYTES = 25 * 1024 * 1024;

/** Valeur explicite pour retirer un prix barré (le vide signifie « ne rien changer »). */
export const CLEAR_TOKEN = "AUCUN";

export type ColumnMapping = Partial<Record<ImportField, number>>;

export function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Association automatique en-tête → champ (nom exact, puis synonymes). */
export function guessMapping(headers: readonly string[]): ColumnMapping {
  const normalized = headers.map(normalizeHeader);
  const mapping: ColumnMapping = {};
  const used = new Set<number>();
  for (const field of IMPORT_FIELDS) {
    const info = IMPORT_FIELD_INFO[field];
    const candidates = [normalizeHeader(info.header), ...info.aliases.map(normalizeHeader)];
    const index = normalized.findIndex((h, i) => !used.has(i) && candidates.includes(h));
    if (index >= 0) {
      mapping[field] = index;
      used.add(index);
    }
  }
  return mapping;
}

/** Une colonne ne peut alimenter qu'un champ ; un index hors fichier est ignoré. */
export function sanitizeMapping(raw: unknown, columnCount: number): ColumnMapping {
  const mapping: ColumnMapping = {};
  if (typeof raw !== "object" || raw === null) return mapping;
  const used = new Set<number>();
  for (const field of IMPORT_FIELDS) {
    const value = (raw as Record<string, unknown>)[field];
    const index = typeof value === "string" && value !== "" ? Number(value) : value;
    if (
      typeof index === "number" &&
      Number.isInteger(index) &&
      index >= 0 &&
      index < columnCount &&
      !used.has(index)
    ) {
      mapping[field] = index;
      used.add(index);
    }
  }
  return mapping;
}

// ─── CSV ─────────────────────────────────────────────────────────────────────

/** Séparateur le plus probable sur la première ligne : « ; » (Excel français), « , » ou tabulation. */
function detectDelimiter(text: string): string {
  const firstLine = text.slice(0, text.search(/\r?\n|$/));
  const counts = [";", ",", "\t"].map((d) => [d, firstLine.split(d).length - 1] as const);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0] && counts[0][1] > 0 ? counts[0][0] : ";";
}

/** Analyse CSV (RFC 4180 : guillemets, guillemets doublés, retours à la ligne cités). */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += char;
    } else if (char === '"' && cell === "") {
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/**
 * Cellule CSV sûre à ouvrir dans un tableur : une valeur commençant par = + - @ (ou
 * tabulation/retour) est préfixée d'une apostrophe pour neutraliser toute formule.
 */
export function csvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Inverse de la neutralisation de `csvCell` : « '- texte » relu depuis un export redevient
 * « - texte ». Seule une apostrophe suivie d'un caractère déclencheur est retirée.
 */
export function unneutralizeCell(value: string): string {
  return /^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value;
}

export function toCsv(rows: readonly (readonly (string | number | null | undefined)[])[]): string {
  // BOM : Excel reconnaît l'UTF-8 (accents) ; « ; » : séparateur des tableurs en français.
  return `﻿${rows.map((r) => r.map(csvCell).join(";")).join("\r\n")}\r\n`;
}

/** Modèle téléchargeable : en-têtes et deux lignes d'exemple FICTIVES. */
export function templateCsv(): string {
  const headers = IMPORT_FIELDS.map((f) => IMPORT_FIELD_INFO[f].header);
  return toCsv([
    headers,
    [
      "",
      "[DÉMO] Exemple de produit",
      "Noir",
      "15000",
      "",
      "",
      "Accroche fictive",
      "",
      "",
      "active",
    ],
    ["", "[DÉMO] Exemple de produit", "Blanc", "15000", "", "", "", "", "", "active"],
  ]);
}
