import { strToU8, zipSync } from "fflate";
import { beforeAll, describe, expect, it } from "vitest";

import {
  applyImport,
  ImportFileError,
  previewImport,
  readImportFile,
  setImportMapping,
  stageImport,
} from "@/features/catalog/import/server/import";
import { asService, withActor } from "@/server/db/client";

// Comptes d'équipe FICTIFS chargés par scripts/db/dev-fixtures.sql.
const CATALOG = "d0000000-0000-4000-8000-000000000003";
const SUPPORT = "d0000000-0000-4000-8000-000000000005";

const csvFile = (text: string, name = "import.csv") =>
  new File([new TextEncoder().encode(text)], name, { type: "text/csv" });

/** Classeur XLSX minimal (chaînes en ligne), construit en mémoire pour le test. */
function xlsxFile(rows: string[][], name = "import.xlsx"): File {
  const col = (i: number) => String.fromCharCode(65 + i);
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const sheetRows = rows
    .map(
      (row, r) =>
        `<row r="${r + 1}">${row
          .map(
            (cell, c) => `<c r="${col(c)}${r + 1}" t="inlineStr"><is><t>${esc(cell)}</t></is></c>`,
          )
          .join("")}</row>`,
    )
    .join("");
  const files = {
    "[Content_Types].xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    ),
    "_rels/.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    "xl/workbook.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Feuille1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    ),
    "xl/worksheets/sheet1.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`,
    ),
  };
  return new File([zipSync(files)], name);
}

let existing = { sku: "", price: 0 };

beforeAll(async () => {
  existing = await withActor(asService, async (tx) => {
    const [row] = await tx<{ sku: string; price: string }[]>`
      select v.sku, v.price_xof::text as price from public.product_variants v
      join public.products p on p.id = v.product_id
      where p.status = 'active' and v.status = 'active' and v.sku is not null
      order by v.sku limit 1`;
    if (!row) throw new Error("aucune variante de test");
    return { sku: row.sku, price: Number(row.price) };
  });
});

describe("lecture des fichiers d'import", () => {
  it("lit un CSV point-virgule avec BOM et devine les colonnes", async () => {
    const parsed = await readImportFile(
      csvFile("﻿sku;produit;prix_xof\r\nABC-1;[DÉMO] Câble;2 500\r\n"),
    );
    expect(parsed.kind).toBe("csv");
    expect(parsed.headers).toEqual(["sku", "produit", "prix_xof"]);
    expect(parsed.rows).toEqual([["ABC-1", "[DÉMO] Câble", "2 500"]]);
    expect(parsed.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("lit un vrai classeur XLSX (première feuille)", async () => {
    const parsed = await readImportFile(
      xlsxFile([
        ["produit", "prix_xof"],
        ["[DÉMO] Support <voiture>", "4500"],
      ]),
    );
    expect(parsed.kind).toBe("xlsx");
    expect(parsed.rows).toEqual([["[DÉMO] Support <voiture>", "4500"]]);
  });

  it("refuse une extension trompeuse, un CSV binaire et un fichier vide", async () => {
    await expect(readImportFile(csvFile("a;b", "x.txt"))).rejects.toBeInstanceOf(ImportFileError);
    await expect(readImportFile(csvFile("a\u0000b"))).rejects.toBeInstanceOf(ImportFileError);
    await expect(readImportFile(csvFile("", "x.csv"))).rejects.toBeInstanceOf(ImportFileError);
    // Un CSV renommé en .xlsx n'a pas la signature d'une archive.
    await expect(readImportFile(csvFile("a;b\n1;2", "x.xlsx"))).rejects.toBeInstanceOf(
      ImportFileError,
    );
    // Une archive sans classeur est refusée avant toute décompression.
    const zipOnly = new File([zipSync({ "autre.txt": strToU8("x") })], "x.xlsx");
    await expect(readImportFile(zipOnly)).rejects.toThrow(/classeur/i);
  });
});

describe("aperçu puis application", () => {
  it("met à jour une variante existante seulement après confirmation de l'aperçu", async () => {
    const newPrice = existing.price + 100;
    const parsed = await readImportFile(
      csvFile(`sku;prix_xof\n${existing.sku};${newPrice}\nINCONNU-SANS-NOM;1000\n`),
    );
    const batchId = await stageImport(CATALOG, "maj.csv", parsed);

    const preview = await previewImport(CATALOG, batchId);
    expect(preview?.plan?.counts).toMatchObject({ update: 1, reject: 1 });
    // L'aperçu n'a rien écrit.
    const before = await withActor(
      asService,
      (tx) =>
        tx<
          { p: string }[]
        >`select price_xof::text as p from public.product_variants where sku = ${existing.sku}`,
    );
    expect(Number(before[0]?.p)).toBe(existing.price);

    // Empreinte périmée : refus sans écriture.
    const stale = await applyImport(CATALOG, batchId, "0".repeat(64));
    expect(stale).toMatchObject({ ok: false, stale: true });

    const applied = await applyImport(CATALOG, batchId, preview?.hash ?? "");
    expect(applied.ok).toBe(true);
    const after = await withActor(
      asService,
      (tx) =>
        tx<
          { p: string }[]
        >`select price_xof::text as p from public.product_variants where sku = ${existing.sku}`,
    );
    expect(Number(after[0]?.p)).toBe(newPrice);

    // Rejeu : même rapport, aucune double application.
    const again = await applyImport(CATALOG, batchId, preview?.hash ?? "");
    expect(again).toMatchObject({ ok: true, report: { replayed: true } });

    // Remise du prix d'origine pour les autres tests.
    await withActor(
      asService,
      (tx) =>
        tx`update public.product_variants set price_xof = ${existing.price} where sku = ${existing.sku}`,
    );
  });

  it("crée un produit brouillon fictif depuis un classeur XLSX", async () => {
    const name = `[DÉMO] Import XLSX ${Date.now()}`;
    const parsed = await readImportFile(
      xlsxFile([
        ["produit", "variante", "prix_xof"],
        [name, "Noir", "3000"],
        [name, "Blanc", "3000"],
      ]),
    );
    const batchId = await stageImport(CATALOG, "creation.xlsx", parsed);
    const preview = await previewImport(CATALOG, batchId);
    expect(preview?.plan?.counts.create).toBe(2);
    const applied = await applyImport(CATALOG, batchId, preview?.hash ?? "");
    if (!applied.ok) throw new Error(applied.message);
    expect(applied.report.created).toHaveLength(1);
    const [product] = await withActor(
      asService,
      (tx) =>
        tx<{ status: string; is_demo: boolean; n: number }[]>`
        select p.status, p.is_demo, (select count(*)::int from public.product_variants v where v.product_id = p.id) as n
        from public.products p where p.id = ${applied.report.created?.[0]?.id ?? ""}::uuid`,
    );
    expect(product).toEqual({ status: "draft", is_demo: true, n: 2 });
  });

  it("changer l'association des colonnes invalide l'aperçu confirmé", async () => {
    const parsed = await readImportFile(
      csvFile(`sku;prix_xof\n${existing.sku};${existing.price}\n`),
    );
    const batchId = await stageImport(CATALOG, "assoc.csv", parsed);
    const preview = await previewImport(CATALOG, batchId);
    expect(await setImportMapping(CATALOG, batchId, { sku: 0 })).toBe(true);
    const outcome = await applyImport(CATALOG, batchId, preview?.hash ?? "");
    expect(outcome).toMatchObject({ ok: false });
  });

  it("le rôle service client ne peut ni déposer ni lire un import", async () => {
    const parsed = await readImportFile(csvFile(`sku;prix_xof\n${existing.sku};1000\n`));
    await expect(stageImport(SUPPORT, "x.csv", parsed)).rejects.toMatchObject({ code: "42501" });
    const batchId = await stageImport(CATALOG, "prive.csv", parsed);
    expect(await previewImport(SUPPORT, batchId)).toBeNull();
    expect(await applyImport(SUPPORT, batchId, "0".repeat(64))).toMatchObject({ ok: false });
  });
});
