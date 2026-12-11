import "server-only";

import { createHash } from "node:crypto";

import { unzipSync } from "fflate";
import { readSheet } from "read-excel-file/node";

import { asUser, type Tx, withActor } from "@/server/db/client";

import {
  type ColumnMapping,
  guessMapping,
  unneutralizeCell,
  IMPORT_MAX_BYTES,
  IMPORT_MAX_ROWS,
  IMPORT_MAX_UNZIPPED_BYTES,
  parseCsv,
  sanitizeMapping,
} from "../format";
import {
  buildImportPlan,
  type CatalogSnapshot,
  type ImportPlan,
  type SnapshotCategory,
  type SnapshotProduct,
  type SnapshotVariant,
} from "../plan";

/**
 * Import du catalogue (AD-02, D-051) — lecture sûre du fichier, zone d'attente, aperçu
 * recalculé sur l'état COURANT du catalogue, application tout ou rien. Toutes les
 * requêtes passent sous l'identité de l'agent (RLS + vérifications des fonctions SQL).
 */

export class ImportFileError extends Error {}

const MAX_COLUMNS = 50;
const MAX_CELL = 10_000;
const MAX_TOTAL_CHARS = 3_000_000;

export interface ParsedFile {
  kind: "csv" | "xlsx";
  sha256: string;
  headers: string[];
  rows: string[][];
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "boolean") return value ? "VRAI" : "FAUX";
  return String(value);
}

function tidy(table: unknown[][]): { headers: string[]; rows: string[][] } {
  // Lignes vides comprises : refus immédiat d'une feuille démesurée, avant tout traitement.
  if (table.length > IMPORT_MAX_ROWS * 2) {
    throw new ImportFileError(`${IMPORT_MAX_ROWS} lignes au plus par import.`);
  }
  const cleaned = table
    .map((row) =>
      row.slice(0, MAX_COLUMNS).map((cell) => unneutralizeCell(cellText(cell).slice(0, MAX_CELL))),
    )
    .filter((row) => row.some((cell) => cell.trim() !== ""));
  // Plafond global : un classeur peut répéter une même chaîne partagée dans des milliers de
  // cellules (petit fichier, énorme contenu) ; au-delà, refus avant tout traitement.
  const total = cleaned.reduce((sum, row) => sum + row.reduce((n, cell) => n + cell.length, 0), 0);
  if (total > MAX_TOTAL_CHARS) throw new ImportFileError("Contenu du fichier trop volumineux.");
  const [headerRow, ...rows] = cleaned;
  if (!headerRow) throw new ImportFileError("Le fichier est vide.");
  const width = Math.min(MAX_COLUMNS, Math.max(headerRow.length, ...rows.map((r) => r.length)));
  const pad = (r: string[]) => Array.from({ length: width }, (_, i) => r[i] ?? "");
  if (rows.length === 0) throw new ImportFileError("Aucune ligne de données sous l'en-tête.");
  if (rows.length > IMPORT_MAX_ROWS) {
    throw new ImportFileError(`${IMPORT_MAX_ROWS} lignes au plus par import.`);
  }
  return { headers: pad(headerRow).map((h) => h.trim()), rows: rows.map(pad) };
}

/** Texte CSV : UTF-8 strict, sinon Windows-1252 (CSV enregistré par Excel sous Windows). */
function decodeText(bytes: Uint8Array): string {
  if (bytes.includes(0)) throw new ImportFileError("Ce fichier n'est pas un CSV texte.");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];

/**
 * Lit un fichier déposé : extension ET signature vérifiées, taille bornée, archive XLSX
 * inspectée avant décompression (taille totale, présence d'un classeur). Le contenu est
 * passé en mémoire à la bibliothèque, jamais un chemin de fichier.
 */
export async function readImportFile(file: File): Promise<ParsedFile> {
  if (file.size === 0) throw new ImportFileError("Le fichier est vide.");
  if (file.size > IMPORT_MAX_BYTES) throw new ImportFileError("Fichier trop lourd (2 Mo au plus).");
  const name = file.name.toLowerCase();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const isZip = ZIP_MAGIC.every((b, i) => bytes[i] === b);

  if (name.endsWith(".xlsx")) {
    if (!isZip) throw new ImportFileError("Ce fichier n'est pas un classeur Excel (.xlsx) valide.");
    let total = 0;
    let workbook = false;
    try {
      // Filtre qui ne décompresse RIEN : seules les tailles annoncées sont lues.
      unzipSync(bytes, {
        filter: (entry) => {
          total += entry.originalSize;
          if (entry.name === "xl/workbook.xml") workbook = true;
          return false;
        },
      });
    } catch {
      throw new ImportFileError("Classeur Excel illisible.");
    }
    if (!workbook) throw new ImportFileError("Ce fichier n'est pas un classeur Excel (.xlsx).");
    if (total > IMPORT_MAX_UNZIPPED_BYTES) {
      throw new ImportFileError("Classeur trop volumineux une fois décompressé.");
    }
    let table: unknown[][];
    try {
      // Nombres lus tels qu'écrits (pas de flottant) : « 12.5 » restera refusé comme prix.
      table = await readSheet(Buffer.from(bytes), { parseNumber: (value: string) => value });
    } catch {
      throw new ImportFileError("Classeur Excel illisible (première feuille).");
    }
    return { kind: "xlsx", sha256, ...tidy(table) };
  }

  if (name.endsWith(".csv")) {
    if (isZip) throw new ImportFileError("Ce fichier est un classeur : enregistrez-le en .xlsx.");
    return { kind: "csv", sha256, ...tidy(parseCsv(decodeText(bytes))) };
  }
  throw new ImportFileError("Formats acceptés : .csv ou .xlsx.");
}

export async function stageImport(userId: string, fileName: string, parsed: ParsedFile) {
  return withActor(asUser(userId), async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      select public.catalog_import_stage(${fileName.slice(0, 200)}, ${parsed.sha256}, ${parsed.kind},
        ${tx.json(parsed.headers)}, ${tx.json(parsed.rows)}, ${tx.json(guessMapping(parsed.headers))}) as id`;
    if (!row) throw new Error("import non enregistré");
    return row.id;
  });
}

export async function setImportMapping(userId: string, batchId: string, mapping: unknown) {
  return withActor(asUser(userId), async (tx) => {
    const [batch] = await tx<{ headers: string[] }[]>`
      select headers from public.catalog_import_batches where id = ${batchId}::uuid and status = 'staged'`;
    if (!batch) return false;
    const clean = sanitizeMapping(mapping, batch.headers.length);
    await tx`select public.catalog_import_set_mapping(${batchId}::uuid, ${tx.json(clean)})`;
    return true;
  });
}

async function loadSnapshot(tx: Tx): Promise<CatalogSnapshot> {
  const products = await tx<
    {
      id: string;
      version: number;
      status: SnapshotProduct["status"];
      name: string;
      category_id: string | null;
      short_description: string | null;
      description: string | null;
      warranty_months: number | null;
      observed: boolean;
    }[]
  >`
    select p.id, p.version, p.status::text as status, p.name, p.category_id, p.short_description,
           p.description, p.warranty_months,
           exists (select 1 from public.product_sources s where s.product_id = p.id) as observed
    from public.products p`;
  const variants = await tx<
    {
      id: string;
      sku: string;
      name: string;
      price_xof: string;
      compare_at_price_xof: string | null;
      status: SnapshotVariant["status"];
      product_id: string;
    }[]
  >`
    select v.id, v.sku, v.name, v.price_xof::text, v.compare_at_price_xof::text, v.status::text as status,
           v.product_id
    from public.product_variants v`;
  const categories = await tx<SnapshotCategory[]>`
    select c.id, c.slug::text as slug, c.name,
           not exists (select 1 from public.categories k where k.parent_id = c.id) as "isLeaf"
    from public.categories c where c.is_active`;
  return {
    products: new Map(
      products.map((p) => [
        p.id,
        {
          id: p.id,
          version: p.version,
          status: p.status,
          name: p.name,
          categoryId: p.category_id,
          shortDescription: p.short_description,
          description: p.description,
          warrantyMonths: p.warranty_months,
          observed: p.observed,
        },
      ]),
    ),
    variants: new Map(
      variants.map((v) => [
        v.sku.toUpperCase(),
        {
          variantId: v.id,
          sku: v.sku,
          name: v.name,
          price: Number(v.price_xof),
          compareAt: v.compare_at_price_xof === null ? null : Number(v.compare_at_price_xof),
          status: v.status,
          productId: v.product_id,
        },
      ]),
    ),
    categories,
  };
}

/** Empreinte du plan : la confirmation doit porter exactement sur l'aperçu affiché. */
export function planHash(plan: ImportPlan): string {
  return createHash("sha256")
    .update(JSON.stringify({ operations: plan.operations, rows: plan.rows }))
    .digest("hex");
}

export interface ImportBatchView {
  id: string;
  fileName: string;
  fileKind: "csv" | "xlsx";
  rowCount: number;
  headers: string[];
  mapping: ColumnMapping;
  status: "staged" | "applied";
  isDemo: boolean;
  createdAt: Date;
  appliedAt: Date | null;
  report: ImportReport | null;
}

export interface ImportReport {
  counts: ImportPlan["counts"];
  rows: {
    line: number;
    sku: string | null;
    product: string | null;
    action: string;
    message: string;
  }[];
  created?: { id: string; slug: string; lines: number[] }[];
  updated?: { id: string; lines: number[] }[];
  replayed?: boolean;
}

type BatchRow = {
  id: string;
  file_name: string;
  file_kind: "csv" | "xlsx";
  row_count: number;
  headers: string[];
  rows: string[][];
  mapping: ColumnMapping;
  status: "staged" | "applied";
  is_demo: boolean;
  created_at: Date;
  applied_at: Date | null;
  report: ImportReport | null;
};

function toView(b: BatchRow): ImportBatchView {
  return {
    id: b.id,
    fileName: b.file_name,
    fileKind: b.file_kind,
    rowCount: b.row_count,
    headers: b.headers,
    mapping: b.mapping,
    status: b.status,
    isDemo: b.is_demo,
    createdAt: b.created_at,
    appliedAt: b.applied_at,
    report: b.report,
  };
}

async function loadBatch(tx: Tx, batchId: string): Promise<BatchRow | undefined> {
  const [batch] = await tx<BatchRow[]>`
    select id, file_name, file_kind, row_count, headers, rows, mapping, status, is_demo,
           created_at, applied_at, report
    from public.catalog_import_batches where id = ${batchId}::uuid`;
  return batch;
}

/** Aperçu : plan recalculé sur l'état courant du catalogue, à chaque affichage. */
export async function previewImport(
  userId: string,
  batchId: string,
): Promise<{ batch: ImportBatchView; plan: ImportPlan | null; hash: string | null } | null> {
  return withActor(asUser(userId), async (tx) => {
    const batch = await loadBatch(tx, batchId);
    if (!batch) return null;
    if (batch.status === "applied") return { batch: toView(batch), plan: null, hash: null };
    const plan = buildImportPlan(batch.rows, batch.mapping, await loadSnapshot(tx));
    return { batch: toView(batch), plan, hash: planHash(plan) };
  });
}

export async function listRecentImports(userId: string): Promise<ImportBatchView[]> {
  return withActor(asUser(userId), async (tx) => {
    const rows = await tx<BatchRow[]>`
      select id, file_name, file_kind, row_count, headers, '[]'::jsonb as rows, mapping, status,
             is_demo, created_at, applied_at, report
      from public.catalog_import_batches order by created_at desc limit 10`;
    return rows.map(toView);
  });
}

export type ApplyOutcome =
  { ok: true; report: ImportReport } | { ok: false; message: string; stale?: boolean };

function rowMessage(row: ImportPlan["rows"][number]): string {
  if (row.errors.length > 0) return row.errors.map((e) => e.message).join(" ");
  const changes = row.changes.map((c) => `${c.field} : ${c.from ?? "—"} → ${c.to ?? "—"}`);
  return [...changes, ...row.warnings].join(" ; ");
}

/**
 * Confirmation : dans UNE transaction, le plan est recalculé sur l'état courant et doit
 * avoir l'empreinte de l'aperçu confirmé ; sinon rien n'est appliqué (aperçu périmé).
 */
export async function applyImport(
  userId: string,
  batchId: string,
  confirmedHash: string,
): Promise<ApplyOutcome> {
  try {
    return await withActor(asUser(userId), async (tx) => {
      const batch = await loadBatch(tx, batchId);
      if (!batch) return { ok: false, message: "Import introuvable." };
      if (batch.status === "applied") {
        const [replay] = await tx<{ r: ImportReport }[]>`
          select public.catalog_import_apply(${batchId}::uuid, ${confirmedHash}, '[]'::jsonb, '{}'::jsonb) as r`;
        return replay
          ? { ok: true, report: replay.r }
          : { ok: false, message: "Import introuvable." };
      }
      const plan = buildImportPlan(batch.rows, batch.mapping, await loadSnapshot(tx));
      if (planHash(plan) !== confirmedHash) {
        return {
          ok: false,
          stale: true,
          message:
            "Le catalogue ou l'association des colonnes a changé depuis l'aperçu. Vérifiez le nouvel aperçu puis confirmez.",
        };
      }
      if (plan.operations.length === 0) {
        return {
          ok: false,
          message: "Aucune ligne à appliquer : corrigez le fichier ou les colonnes.",
        };
      }
      const report: ImportReport = {
        counts: plan.counts,
        rows: plan.rows.map((row) => ({
          line: row.line,
          sku: row.sku,
          product: row.product,
          action: row.action,
          message: rowMessage(row),
        })),
      };
      const [applied] = await tx<{ r: ImportReport }[]>`
        select public.catalog_import_apply(${batchId}::uuid, ${confirmedHash},
          ${tx.json(JSON.parse(JSON.stringify(plan.operations)))}, ${tx.json(JSON.parse(JSON.stringify(report)))}) as r`;
      if (!applied) throw new Error("import non appliqué");
      return { ok: true, report: applied.r };
    });
  } catch (error) {
    const { code, hint } =
      typeof error === "object" && error !== null
        ? (error as { code?: string; hint?: string })
        : {};
    if (code === "42501") return { ok: false, message: "Votre rôle ne permet pas cet import." };
    if (hint === "version_conflict") {
      return {
        ok: false,
        stale: true,
        message:
          "Un produit a été modifié pendant l'import : rien n'a été appliqué. Vérifiez le nouvel aperçu.",
      };
    }
    if (hint === "sku_taken") {
      return {
        ok: false,
        stale: true,
        message: "Un SKU vient d'être utilisé ailleurs : rien n'a été appliqué.",
      };
    }
    if (hint === "already_applied") {
      return { ok: false, message: "Cet import a déjà été appliqué." };
    }
    throw error;
  }
}

export async function getImportReport(userId: string, batchId: string) {
  return withActor(asUser(userId), async (tx) => {
    const [row] = await tx<{ file_name: string; report: ImportReport | null }[]>`
      select file_name, report from public.catalog_import_batches
      where id = ${batchId}::uuid and status = 'applied'`;
    return row ?? null;
  });
}
