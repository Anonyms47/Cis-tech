import { describe, expect, it } from "vitest";

import {
  csvCell,
  guessMapping,
  parseCsv,
  sanitizeMapping,
  templateCsv,
  toCsv,
  unneutralizeCell,
} from "@/features/catalog/import/format";
import {
  buildImportPlan,
  type CatalogSnapshot,
  type SnapshotProduct,
  type SnapshotVariant,
} from "@/features/catalog/import/plan";

const CAT = "c0000000-0000-4000-8000-000000000001";
const UNIVERSE = "c0000000-0000-4000-8000-000000000002";
const P1 = "p0000000-0000-4000-8000-000000000001";

function snapshot(
  overrides: Partial<SnapshotProduct> = {},
  variants: Partial<SnapshotVariant>[] = [{}],
): CatalogSnapshot {
  const product: SnapshotProduct = {
    id: P1,
    version: 3,
    status: "active",
    name: "Écouteurs Alpha",
    categoryId: CAT,
    shortDescription: null,
    description: null,
    warrantyMonths: null,
    observed: true,
    ...overrides,
  };
  const list: SnapshotVariant[] = variants.map((v, i) => ({
    variantId: `v000000${i}-0000-4000-8000-000000000001`,
    sku: `ALPHA-${i + 1}`,
    name: i === 0 ? "Noir" : `Variante ${i + 1}`,
    price: 10000,
    compareAt: null,
    status: "active",
    productId: P1,
    ...v,
  }));
  return {
    products: new Map([[P1, product]]),
    variants: new Map(list.map((v) => [v.sku, v])),
    categories: [
      { id: CAT, slug: "ecouteurs-sans-fil", name: "Écouteurs sans fil", isLeaf: true },
      { id: UNIVERSE, slug: "audio", name: "Audio", isLeaf: false },
    ],
  };
}

const HEADERS = [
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
];
const MAPPING = guessMapping(HEADERS);
const row = (cells: Partial<Record<string, string>>) => HEADERS.map((h) => cells[h] ?? "");

describe("import du catalogue — format (D-051)", () => {
  it("analyse un CSV « ; » avec BOM, guillemets et retour à la ligne cité", () => {
    const rows = parseCsv('﻿sku;produit\r\nA-1;"Coque ""Pro""\nnoire"\r\n\r\n;Câble\n');
    expect(rows).toEqual([
      ["sku", "produit"],
      ["A-1", 'Coque "Pro"\nnoire'],
      ["", "Câble"],
    ]);
    expect(parseCsv("sku,prix_xof\nA,100")).toEqual([
      ["sku", "prix_xof"],
      ["A", "100"],
    ]);
  });

  it("neutralise les formules dans les exports (injection CSV)", () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell("+221 77")).toBe("'+221 77");
    expect(csvCell("-5")).toBe("'-5");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell("Texte; normal")).toBe('"Texte; normal"');
    expect(toCsv([["a", 1]]).startsWith("﻿a;1")).toBe(true);
  });

  it("associe les en-têtes, synonymes et accents compris ; une colonne par champ", () => {
    expect(guessMapping(["Référence", "Nom du produit", "Prix FCFA", "Catégorie"])).toEqual({
      sku: 0,
      produit: 1,
      prix: 2,
      categorie: 3,
    });
    expect(sanitizeMapping({ sku: "0", produit: 0, prix: 9, statut: "x" }, 3)).toEqual({ sku: 0 });
  });

  it("le modèle reprend tous les champs et des exemples marqués [DÉMO]", () => {
    const [headers, example] = parseCsv(templateCsv());
    expect(headers).toEqual(HEADERS);
    expect(example?.[1]).toContain("[DÉMO]");
  });
});

describe("import du catalogue — plan (D-051)", () => {
  it("SKU connu : seules les cellules remplies changent, jamais d'écrasement par du vide", () => {
    const plan = buildImportPlan(
      [row({ sku: "alpha-1", prix_xof: "12 500" })],
      MAPPING,
      snapshot(),
    );
    expect(plan.counts).toEqual({ create: 0, update: 1, unchanged: 0, reject: 0 });
    expect(plan.rows[0]?.changes).toEqual([{ field: "prix", from: "10 000", to: "12 500" }]);
    expect(plan.rows[0]?.warnings[0]).toContain("site officiel");
    const op = plan.operations[0];
    expect(op?.kind).toBe("update");
    if (op?.kind !== "update") return;
    expect(op.expectedVersion).toBe(3);
    expect(op.product).toBeNull();
    expect(op.variants[0]?.payload).toEqual({
      name: "Noir",
      price_xof: 12500,
      compare_at_price_xof: null,
      status: "active",
    });
  });

  it("ligne identique : inchangée, aucune opération", () => {
    const plan = buildImportPlan([row({ sku: "ALPHA-1", prix_xof: "10000" })], MAPPING, snapshot());
    expect(plan.counts.unchanged).toBe(1);
    expect(plan.operations).toEqual([]);
  });

  it("variation de prix importante signalée ; AUCUN retire le prix barré", () => {
    const plan = buildImportPlan(
      [row({ sku: "ALPHA-1", prix_xof: "20000", prix_barre_xof: "aucun" })],
      MAPPING,
      snapshot({}, [{ compareAt: 25000 }]),
    );
    expect(plan.rows[0]?.warnings).toContain("Variation de prix importante (+100 %).");
    expect(plan.rows[0]?.changes.map((c) => c.field)).toEqual(["prix", "prixBarre"]);
  });

  it("rejets ligne par ligne : prix décimal, prix barré trop bas, catégorie univers, doublon", () => {
    const plan = buildImportPlan(
      [
        row({ produit: "[DÉMO] Câble", prix_xof: "12.5" }),
        row({ produit: "[DÉMO] Coque", prix_xof: "5000", prix_barre_xof: "4000" }),
        row({ produit: "[DÉMO] Housse", prix_xof: "5000", categorie: "Audio" }),
        row({ sku: "NOUV-1", produit: "[DÉMO] Support", prix_xof: "3000" }),
        row({ sku: "nouv-1", produit: "[DÉMO] Support", prix_xof: "3000" }),
        row({ produit: "[DÉMO] Sans prix" }),
      ],
      MAPPING,
      snapshot(),
    );
    expect(plan.rows.map((r) => r.action)).toEqual([
      "reject",
      "reject",
      "reject",
      "create",
      "reject",
      "reject",
    ]);
    expect(plan.rows[0]?.errors[0]?.field).toBe("prix");
    expect(plan.rows[2]?.errors[0]?.message).toBe("Choisissez une catégorie, pas un univers.");
    expect(plan.rows[4]?.errors[0]?.message).toBe("SKU en double : déjà à la ligne 5.");
    expect(plan.operations).toHaveLength(1);
  });

  it("créations : les lignes de même nom forment un produit à plusieurs variantes", () => {
    const plan = buildImportPlan(
      [
        row({
          produit: "[DÉMO] Chargeur",
          variante: "Blanc",
          prix_xof: "8000",
          categorie: "ecouteurs-sans-fil",
        }),
        row({ produit: "[demo] chargeur", variante: "Noir", prix_xof: "8500" }),
      ],
      MAPPING,
      snapshot(),
    );
    expect(plan.counts.create).toBe(2);
    expect(plan.operations).toHaveLength(1);
    const op = plan.operations[0];
    if (op?.kind !== "create") throw new Error("création attendue");
    expect(op.product.category_id).toBe(CAT);
    expect(op.variants.map((v) => [v.name, v.price_xof])).toEqual([
      ["Blanc", 8000],
      ["Noir", 8500],
    ]);
  });

  it("nom déjà utilisé : nouveau produit distinct, jamais fusionné, avec avertissement", () => {
    const plan = buildImportPlan(
      [row({ produit: "écouteurs alpha", prix_xof: "9000" })],
      MAPPING,
      snapshot(),
    );
    expect(plan.counts.create).toBe(1);
    expect(plan.rows[0]?.warnings[0]).toContain("sans fusion");
  });

  it("valeurs contradictoires pour un même produit : toutes ses lignes rejetées", () => {
    const plan = buildImportPlan(
      [
        row({ sku: "ALPHA-1", produit: "Écouteurs Alpha v2" }),
        row({ sku: "ALPHA-2", produit: "Écouteurs Alpha v3" }),
      ],
      MAPPING,
      snapshot({}, [{}, {}]),
    );
    expect(plan.counts.reject).toBe(2);
    expect(plan.operations).toEqual([]);
  });

  it("archiver la dernière variante active d'un produit publié est refusé", () => {
    const plan = buildImportPlan(
      [row({ sku: "ALPHA-1", statut_variante: "archivee" })],
      MAPPING,
      snapshot(),
    );
    expect(plan.rows[0]?.action).toBe("reject");
    expect(plan.operations).toEqual([]);
  });

  it("changement du produit seul : porté par la ligne, payload complet sans perte", () => {
    const plan = buildImportPlan(
      [row({ sku: "ALPHA-1", garantie_mois: "12" })],
      MAPPING,
      snapshot({ shortDescription: "Accroche relevée" }),
    );
    const op = plan.operations[0];
    if (op?.kind !== "update") throw new Error("mise à jour attendue");
    expect(op.product).toEqual({
      name: "Écouteurs Alpha",
      category_id: CAT,
      short_description: "Accroche relevée",
      description: null,
      warranty_months: 12,
    });
    expect(op.variants).toEqual([]);
    expect(plan.rows[0]?.changes).toEqual([{ field: "garantie", from: null, to: "12 mois" }]);
  });

  it("produit archivé : à restaurer avant import", () => {
    const plan = buildImportPlan(
      [row({ sku: "ALPHA-1", prix_xof: "9000" })],
      MAPPING,
      snapshot({ status: "archived" }),
    );
    expect(plan.rows[0]?.errors[0]?.message).toContain("Produit archivé");
  });
});

describe("aller-retour export → import", () => {
  it("retire seulement l'apostrophe ajoutée devant un caractère déclencheur", () => {
    expect(unneutralizeCell("'- puce")).toBe("- puce");
    expect(unneutralizeCell("'=SOMME(A1)")).toBe("=SOMME(A1)");
    expect(unneutralizeCell("'déjà entre apostrophes")).toBe("'déjà entre apostrophes");
    expect(unneutralizeCell("texte")).toBe("texte");
  });

  it("une cellule exportée puis relue redevient identique", () => {
    const values = [
      "- Câble tressé",
      "=1+1",
      "+221",
      "@marque",
      'Dit "pro"; 2 m',
      "Ligne 1\nLigne 2",
    ];
    const [row] = parseCsv(toCsv([values]).replace(/^﻿/, ""));
    expect(row?.map(unneutralizeCell)).toEqual(values);
  });
});
