import { describe, expect, it } from "vitest";

import { toCsv } from "@/features/catalog/import/format";
import {
  previewImport,
  readImportFile,
  stageImport,
} from "@/features/catalog/import/server/import";
import { exportCatalog } from "@/features/catalog/server/export";

// Comptes d'équipe FICTIFS chargés par scripts/db/dev-fixtures.sql.
const OWNER = "d0000000-0000-4000-8000-000000000001";
const CATALOG = "d0000000-0000-4000-8000-000000000003";
const SUPPORT = "d0000000-0000-4000-8000-000000000005";

const ALL = { filter: "tous" as const, categoryId: null, q: null };

describe("export du catalogue limité par droits", () => {
  it("direction : colonnes du modèle d'import, puis stock et coût", async () => {
    const { rows, truncated } = await exportCatalog(OWNER, ALL, { costs: true, stock: true });
    expect(truncated).toBe(false);
    expect(rows[0]).toEqual([
      "sku",
      "produit",
      "variante",
      "prix_xof",
      "prix_barre_xof",
      "categorie",
      "accroche",
      "description",
      "garantie_mois",
      "statut_variante",
      "statut_produit",
      "fictif",
      "disponible",
      "cout_xof",
    ]);
    expect(rows.length).toBeGreaterThan(1);
    // Prix entiers, jamais de décimale.
    for (const row of rows.slice(1)) expect(row[3]).toMatch(/^[0-9]+$/);
  });

  it("service client : ni stock ni coût", async () => {
    const { rows } = await exportCatalog(SUPPORT, ALL, { costs: false, stock: false });
    expect(rows[0]).not.toContain("cout_xof");
    expect(rows[0]).not.toContain("disponible");
  });

  it("RLS en défense : un coût demandé sans margins.view reste vide", async () => {
    const { rows } = await exportCatalog(CATALOG, ALL, { costs: true, stock: false });
    const costIndex = rows[0]?.indexOf("cout_xof") ?? -1;
    expect(costIndex).toBeGreaterThan(0);
    expect(rows.slice(1).every((row) => row[costIndex] === "")).toBe(true);
  });

  it("archives exclues par défaut, incluses avec le filtre archives seulement", async () => {
    const active = await exportCatalog(OWNER, ALL, { costs: false, stock: false });
    const statusIndex = active.rows[0]?.indexOf("statut_produit") ?? -1;
    expect(active.rows.slice(1).some((row) => row[statusIndex] === "archive")).toBe(false);
    const archived = await exportCatalog(
      OWNER,
      { ...ALL, filter: "archives" },
      { costs: false, stock: false },
    );
    expect(archived.rows.slice(1).every((row) => row[statusIndex] === "archive")).toBe(true);
  });

  it("aller-retour : l'export réimporté tel quel ne change rien", async () => {
    const { rows } = await exportCatalog(CATALOG, ALL, { costs: false, stock: true });
    const file = new File([new TextEncoder().encode(toCsv(rows))], "export.csv");
    const parsed = await readImportFile(file);
    const batchId = await stageImport(CATALOG, "export.csv", parsed);
    const preview = await previewImport(CATALOG, batchId);
    expect(preview?.plan?.counts).toMatchObject({ create: 0, update: 0, reject: 0 });
    expect(preview?.plan?.counts.unchanged).toBe(rows.length - 1);
  });
});
