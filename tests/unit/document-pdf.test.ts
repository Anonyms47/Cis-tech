import { readFile, writeFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { DOCUMENT_LOGO_FILE, parseVectorLogo } from "@/server/documents/logo";
import { pdfText, renderOrderDocumentPdf } from "@/server/documents/render-pdf";
import {
  documentSnapshotSchema,
  type DocumentKind,
  type RenderableDocument,
} from "@/server/documents/snapshot";

// Données FICTIVES : la forme est celle produite par private.order_document_snapshot.
const snapshot = {
  kind: "receipt",
  order_number: "CT-2026-000042",
  placed_at: "2026-12-10T16:56:00Z",
  source: "storefront",
  contact: { name: "[DÉMO] Client fictif", phone: "+221770000000" },
  delivery: {
    fee_status: "fixed",
    zone: "[DÉMO] Dakar centre",
    district: "Plateau",
    landmark: "[DÉMO] Repère fictif",
    instructions: null,
    secondary_phone: null,
  },
  customer_note: null,
  payment: { method: "cash_on_delivery", state: "paid", verified_at: "2026-12-10T18:30:00Z" },
  lines: [
    {
      product: "AirPods 3",
      variant: "Standard",
      sku: "CT-4-AIRPODS-3-01",
      quantity: 1,
      unit_price_xof: 5000,
      line_total_xof: 5000,
    },
    {
      product: "Chargeur Rapide pour Voiture",
      variant: "Standard",
      sku: "CT-33-CHARGEUR-RAPIDE-POUR-VOITURE-01",
      quantity: 2,
      unit_price_xof: 2500,
      line_total_xof: 5000,
    },
  ],
  subtotal_xof: 10000,
  delivery_fee_xof: 1000,
  total_xof: 11000,
  legal_identity: null,
  issued_by: "[DÉMO] Gestion",
  supersedes: null,
};

function documentOf(
  kind: DocumentKind,
  extra: Partial<RenderableDocument> = {},
): RenderableDocument {
  return {
    number: `${kind === "receipt" ? "RC" : kind === "preparation" ? "BP" : "BL"}-2026-000001`,
    kind,
    version: 1,
    issuedAt: new Date("2026-12-10T18:31:00Z"),
    isDemo: true,
    voided: null,
    snapshot: documentSnapshotSchema.parse({ ...snapshot, kind }),
    ...extra,
  };
}

function pageCount(pdf: Buffer): number {
  return pdf.toString("latin1").match(/\/Type \/Page\b/g)?.length ?? 0;
}

describe("documents PDF (D-048)", () => {
  it("le logo vient du lockup généré par le script de marque", async () => {
    const logo = parseVectorLogo(await readFile(DOCUMENT_LOGO_FILE, "utf8"));
    expect(logo.width).toBeGreaterThan(logo.height);
    expect(logo.paths.length).toBeGreaterThanOrEqual(2);
    expect(() => parseVectorLogo("<svg></svg>")).toThrow();
  });

  it.each(["preparation", "delivery_note", "receipt"] as const)(
    "%s : PDF valide d'une page, polices de marque embarquées, métadonnées [DÉMO]",
    async (kind) => {
      const pdf = await renderOrderDocumentPdf(documentOf(kind));
      const raw = pdf.toString("latin1");
      expect(raw.startsWith("%PDF-")).toBe(true);
      expect(raw.trimEnd().endsWith("%%EOF")).toBe(true);
      expect(pageCount(pdf)).toBe(1);
      expect(raw).toMatch(/\/FontName \/[A-Z]{6}\+Manrope/);
      expect(raw).not.toMatch(/\/BaseFont \/Helvetica/);
      if (process.env.CIS_WRITE_SAMPLE_PDF) {
        await writeFile(`${process.env.CIS_WRITE_SAMPLE_PDF}/${kind}.pdf`, pdf);
      }
    },
  );

  it("document annulé et commande longue : plusieurs pages, rendu sans erreur", async () => {
    const lines = Array.from({ length: 40 }, (_, i) => ({
      ...snapshot.lines[0]!,
      sku: `CT-TEST-${i}`,
    }));
    const pdf = await renderOrderDocumentPdf(
      documentOf("preparation", {
        voided: { at: new Date("2026-12-10T19:00:00Z"), reason: "[DÉMO] Erreur de saisie" },
        snapshot: documentSnapshotSchema.parse({ ...snapshot, kind: "preparation", lines }),
      }),
    );
    expect(pageCount(pdf)).toBeGreaterThan(1);
    if (process.env.CIS_WRITE_SAMPLE_PDF) {
      await writeFile(`${process.env.CIS_WRITE_SAMPLE_PDF}/voided-long.pdf`, pdf);
    }
  });

  it("espaces fines (absentes de la police) converties en espace insécable", () => {
    expect(pdfText("11\u202F000\u00A0F\u202FCFA")).toBe("11\u00A0000\u00A0F\u00A0CFA");
    expect(pdfText("sans espace fine")).toBe("sans espace fine");
  });

  it("refuse un contenu figé incomplet ou un montant non entier", () => {
    expect(() => documentSnapshotSchema.parse({ ...snapshot, total_xof: 10.5 })).toThrow();
    expect(() => documentSnapshotSchema.parse({ ...snapshot, lines: undefined })).toThrow();
  });
});
