import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

import PDFDocument from "pdfkit";

import { formatXof, toXof } from "@/lib/commerce/money";
import { formatDateTime } from "@/lib/locale/dates";
import { formatPhoneDisplay } from "@/lib/locale/phone";

import { loadDocumentLogo, type VectorLogo } from "./logo";
import { DOCUMENT_TITLES, type RenderableDocument } from "./snapshot";

/**
 * Rendu PDF A4 d'un document de commande (AD-05, D-048), à partir de son contenu FIGÉ.
 * Polices de marque en instances statiques (scripts/documents/build_pdf_fonts.py), logo
 * vectoriel de référence, dates au fuseau de Dakar, montants XOF entiers.
 * Mentions obligatoires : « [DÉMO] » pour une commande fictive, « ANNULÉ » avec le motif pour
 * un document annulé, absence d'identité légale validée (ce n'est jamais une facture).
 */

const FONT_DIR = path.join(process.cwd(), "src/server/documents/fonts");

const COLORS = {
  ink: "#08090B", // Obsidian
  muted: "#5C636E", // neutre 600 : ≥ 4,5:1 sur blanc (Titanium interdit en texte sur clair)
  line: "#D3D8DE",
  panel: "#F3F5F7", // Ice Silver
  demoBg: "#FFF4C2",
  danger: "#C42B2B",
  dangerBg: "#FCECEC",
} as const;

const PAGE = { width: 595.28, height: 841.89, margin: 48 } as const;
const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2;
const FOOTER_TOP = PAGE.height - PAGE.margin - 46;

const PAYMENT_METHODS: Record<string, string> = {
  cash_on_delivery: "Paiement à la livraison",
  cash: "Espèces",
  wave: "Wave",
  orange_money: "Orange Money",
  bank_transfer: "Virement",
};

let fontsPromise: Promise<Record<"body" | "bodyBold" | "title", Buffer>> | null = null;

function loadFonts() {
  fontsPromise ??= Promise.all([
    readFile(path.join(FONT_DIR, "manrope-400.ttf")),
    readFile(path.join(FONT_DIR, "manrope-600.ttf")),
    readFile(path.join(FONT_DIR, "space-grotesk-500.ttf")),
  ]).then(([body, bodyBold, title]) => ({ body, bodyBold, title }));
  return fontsPromise;
}

type Doc = PDFKit.PDFDocument;

/**
 * Les instances statiques (sous-ensemble latin) n'ont ni espace fine insécable (U+202F, utilisée
 * par le formatage français des montants) ni espace fine (U+2009) : elles deviennent l'espace
 * insécable U+00A0, présente dans la police, qui empêche aussi la coupure « 5 000 | F CFA ».
 */
export function pdfText(value: string): string {
  return value.replace(/[\u202F\u2009\u2007]/g, "\u00A0");
}

const money = (amount: number) => pdfText(formatXof(toXof(amount)));
const when = (date: Date) => pdfText(formatDateTime(date));

interface Column {
  label: string;
  width: number;
  align?: "left" | "right" | "center";
  value: (line: RenderableDocument["snapshot"]["lines"][number]) => string;
}

function columnsFor(kind: RenderableDocument["kind"]): Column[] {
  const quantity: Column = {
    label: "Qté",
    width: 40,
    align: "right",
    value: (l) => String(l.quantity),
  };
  if (kind === "receipt") {
    return [
      { label: "Article", width: CONTENT_WIDTH - 40 - 90 - 95, value: (l) => articleLabel(l) },
      quantity,
      {
        label: "Prix unitaire",
        width: 90,
        align: "right",
        value: (l) => money(l.unit_price_xof),
      },
      {
        label: "Total",
        width: 95,
        align: "right",
        value: (l) => money(l.line_total_xof),
      },
    ];
  }
  const check: Column = {
    label: kind === "preparation" ? "Préparé" : "Remis",
    width: 56,
    align: "center",
    value: () => "",
  };
  return [
    { label: "Article", width: CONTENT_WIDTH - 150 - 40 - 56, value: (l) => articleLabel(l) },
    { label: "Référence", width: 150, value: (l) => l.sku },
    quantity,
    check,
  ];
}

function articleLabel(line: { product: string; variant: string }): string {
  return line.variant && line.variant !== "Standard"
    ? `${line.product} — ${line.variant}`
    : line.product;
}

function drawLogo(doc: Doc, logo: VectorLogo, x: number, y: number, height: number) {
  const scale = height / logo.height;
  doc.save();
  doc.translate(x, y).scale(scale);
  for (const p of logo.paths) {
    doc.path(p.d).fill(p.fill, p.evenOdd ? "even-odd" : "non-zero");
  }
  doc.restore();
}

function label(doc: Doc, text: string, x: number, y: number, width?: number) {
  doc
    .font("bodyBold")
    .fontSize(7.5)
    .fillColor(COLORS.muted)
    .text(pdfText(text.toUpperCase()), x, y, { width, characterSpacing: 0.6 });
}

function field(doc: Doc, title: string, value: string, x: number, y: number, width: number) {
  label(doc, title, x, y, width);
  doc
    .font("body")
    .fontSize(9.5)
    .fillColor(COLORS.ink)
    .text(pdfText(value), x, y + 11, { width });
  return doc.y;
}

function banner(doc: Doc, text: string, background: string, color: string) {
  const y = doc.y;
  const height =
    doc
      .font("bodyBold")
      .fontSize(9)
      .heightOfString(text, { width: CONTENT_WIDTH - 24 }) + 14;
  doc.rect(PAGE.margin, y, CONTENT_WIDTH, height).fill(background);
  doc.fillColor(color).text(pdfText(text), PAGE.margin + 12, y + 7, { width: CONTENT_WIDTH - 24 });
  doc.y = y + height + 10;
}

function footer(doc: Doc, document: RenderableDocument, page: number, pages: number) {
  const legal =
    document.snapshot.legal_identity === null
      ? "Identité légale de CIS-TECH non fournie et non validée : ce document n'est pas une facture et n'a aucune valeur fiscale."
      : "Document interne de suivi de commande — ce n'est pas une facture.";
  const voided = document.voided ? "DOCUMENT ANNULÉ. " : "";
  const demo = document.isDemo
    ? " Proposition indépendante et non officielle réalisée par Drifty : commande fictive de démonstration."
    : "";
  doc.moveTo(PAGE.margin, FOOTER_TOP).lineTo(PAGE.width - PAGE.margin, FOOTER_TOP);
  doc.lineWidth(0.5).strokeColor(COLORS.line).stroke();
  doc
    .font("body")
    .fontSize(7.5)
    .fillColor(COLORS.muted)
    .text(voided + legal + demo, PAGE.margin, FOOTER_TOP + 8, { width: CONTENT_WIDTH - 70 });
  doc.text(`Page ${page} / ${pages}`, PAGE.width - PAGE.margin - 60, FOOTER_TOP + 8, {
    width: 60,
    align: "right",
  });
}

function tableHeader(doc: Doc, columns: Column[]) {
  const y = doc.y;
  doc.rect(PAGE.margin, y, CONTENT_WIDTH, 20).fill(COLORS.panel);
  let x = PAGE.margin;
  for (const column of columns) {
    doc
      .font("bodyBold")
      .fontSize(7.5)
      .fillColor(COLORS.muted)
      .text(column.label.toUpperCase(), x + 6, y + 6.5, {
        width: column.width - 12,
        align: column.align ?? "left",
        characterSpacing: 0.4,
      });
    x += column.width;
  }
  doc.y = y + 20;
}

function header(doc: Doc, document: RenderableDocument, logo: VectorLogo) {
  drawLogo(doc, logo, PAGE.margin, PAGE.margin, 22);
  const title = `${document.isDemo ? "[DÉMO] " : ""}${DOCUMENT_TITLES[document.kind]}`;
  doc
    .font("title")
    .fontSize(17)
    .fillColor(COLORS.ink)
    .text(title, PAGE.margin, PAGE.margin - 2, { width: CONTENT_WIDTH, align: "right" });
  doc
    .font("body")
    .fontSize(9.5)
    .fillColor(COLORS.muted)
    .text(
      `N° ${document.number}${document.version > 1 ? ` · version ${document.version}` : ""}`,
      PAGE.margin,
      doc.y + 2,
      { width: CONTENT_WIDTH, align: "right" },
    );
  doc.y = Math.max(doc.y, PAGE.margin + 22) + 20;
}

/** Produit le PDF (octets). Aucune donnée n'est lue ailleurs que dans `document`. */
export async function renderOrderDocumentPdf(document: RenderableDocument): Promise<Buffer> {
  const [fonts, logo] = await Promise.all([loadFonts(), loadDocumentLogo()]);
  const s = document.snapshot;
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: PAGE.margin, bottom: 0, left: PAGE.margin, right: PAGE.margin },
    bufferPages: true,
    // Chaîne vide : pdfkit ne charge aucune police standard (fichiers AFM) ; seules les polices
    // de marque embarquées ci-dessous sont utilisées.
    font: "",
    info: {
      Title: `${DOCUMENT_TITLES[document.kind]} ${document.number}${document.isDemo ? " [DÉMO]" : ""}`,
      Author: document.isDemo ? "CIS-TECH — démonstration Drifty (non officielle)" : "CIS-TECH",
      Subject: `Commande ${s.order_number}`,
      Creator: "CIS-TECH The Next Experience",
    },
    lang: "fr-FR",
  });
  doc.registerFont("body", fonts.body);
  doc.registerFont("bodyBold", fonts.bodyBold);
  doc.registerFont("title", fonts.title);

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  header(doc, document, logo);

  if (document.voided) {
    banner(
      doc,
      `DOCUMENT ANNULÉ le ${when(document.voided.at)} — motif : ${document.voided.reason}`,
      COLORS.dangerBg,
      COLORS.danger,
    );
  }
  if (document.isDemo) {
    banner(
      doc,
      "[DÉMO] Document fictif de démonstration : aucune marchandise, aucun paiement, aucune valeur commerciale ni légale.",
      COLORS.demoBg,
      COLORS.ink,
    );
  }

  // Références
  const third = CONTENT_WIDTH / 3;
  const top = doc.y;
  const bottoms = [
    field(doc, "Commande", s.order_number, PAGE.margin, top, third - 12),
    field(doc, "Passée le", when(new Date(s.placed_at)), PAGE.margin + third, top, third - 12),
    field(
      doc,
      "Émis le",
      `${when(document.issuedAt)}\npar ${s.issued_by}`,
      PAGE.margin + third * 2,
      top,
      third,
    ),
  ];
  doc.y = Math.max(...bottoms) + 14;
  if (s.supersedes) {
    doc
      .font("body")
      .fontSize(8.5)
      .fillColor(COLORS.muted)
      .text(`Remplace le document ${s.supersedes}.`, PAGE.margin, doc.y, { width: CONTENT_WIDTH });
    doc.y += 8;
  }

  // Client et livraison
  const half = CONTENT_WIDTH / 2;
  const blockTop = doc.y;
  const contact = [s.contact.name, formatPhoneDisplay(s.contact.phone)];
  if (s.delivery.secondary_phone)
    contact.push(`Second numéro : ${formatPhoneDisplay(s.delivery.secondary_phone)}`);
  const leftBottom = field(doc, "Client", contact.join("\n"), PAGE.margin, blockTop, half - 16);
  const delivery =
    s.delivery.fee_status === "not_applicable"
      ? ["Remise au comptoir, sans livraison"]
      : [
          [s.delivery.zone ?? "Zone à préciser", s.delivery.district].filter(Boolean).join(" — "),
          s.delivery.landmark ? `Repère : ${s.delivery.landmark}` : null,
          s.delivery.instructions ? `Instructions : ${s.delivery.instructions}` : null,
        ].filter((v): v is string => Boolean(v));
  const rightBottom = field(
    doc,
    "Livraison",
    delivery.join("\n"),
    PAGE.margin + half,
    blockTop,
    half,
  );
  doc.y = Math.max(leftBottom, rightBottom) + 18;

  // Lignes
  const columns = columnsFor(document.kind);
  tableHeader(doc, columns);
  for (const line of s.lines) {
    const cells = columns.map((c) => pdfText(c.value(line)));
    const rowHeight =
      Math.max(
        ...columns.map((c, i) =>
          doc
            .font("body")
            .fontSize(9.5)
            .heightOfString(cells[i] ?? "", { width: c.width - 12 }),
        ),
      ) + 14;
    if (doc.y + rowHeight > FOOTER_TOP - 90) {
      doc.addPage();
      doc.y = PAGE.margin;
      tableHeader(doc, columns);
    }
    const y = doc.y;
    let x = PAGE.margin;
    columns.forEach((column, i) => {
      if (column.label === "Préparé" || column.label === "Remis") {
        doc
          .rect(x + column.width / 2 - 5.5, y + 6, 11, 11)
          .lineWidth(0.8)
          .strokeColor(COLORS.ink)
          .stroke();
      } else {
        doc
          .font("body")
          .fontSize(9.5)
          .fillColor(COLORS.ink)
          .text(cells[i] ?? "", x + 6, y + 7, {
            width: column.width - 12,
            align: column.align ?? "left",
          });
      }
      x += column.width;
    });
    doc
      .moveTo(PAGE.margin, y + rowHeight)
      .lineTo(PAGE.width - PAGE.margin, y + rowHeight)
      .lineWidth(0.5)
      .strokeColor(COLORS.line)
      .stroke();
    doc.y = y + rowHeight;
  }

  const units = s.lines.reduce((n, l) => n + l.quantity, 0);
  doc.y += 10;

  // Pied selon le type
  const right = (title: string, value: string, strong = false) => {
    const y = doc.y;
    doc
      .font(strong ? "bodyBold" : "body")
      .fontSize(strong ? 11 : 9.5)
      .fillColor(strong ? COLORS.ink : COLORS.muted)
      .text(title, PAGE.margin + CONTENT_WIDTH - 260, y, { width: 150 });
    doc
      .fillColor(COLORS.ink)
      .text(value, PAGE.margin + CONTENT_WIDTH - 110, y, { width: 110, align: "right" });
    doc.y = y + (strong ? 18 : 15);
  };

  if (document.kind === "receipt") {
    right("Sous-total", money(s.subtotal_xof));
    right(
      "Livraison",
      s.delivery.fee_status === "not_applicable" ? "Sans objet" : money(s.delivery_fee_xof),
    );
    right("Total payé", money(s.total_xof), true);
    doc.y += 6;
    const method = s.payment.method ? (PAYMENT_METHODS[s.payment.method] ?? s.payment.method) : "—";
    const verified = s.payment.verified_at
      ? ` · paiement vérifié le ${when(new Date(s.payment.verified_at))}`
      : "";
    doc
      .font("body")
      .fontSize(9.5)
      .fillColor(COLORS.ink)
      .text(`Mode de paiement : ${method}${verified}.`, PAGE.margin, doc.y, {
        width: CONTENT_WIDTH,
      });
  } else {
    doc
      .font("bodyBold")
      .fontSize(9.5)
      .fillColor(COLORS.ink)
      .text(`${units} article${units > 1 ? "s" : ""} au total.`, PAGE.margin, doc.y);
    doc.y += 8;
    if (document.kind === "delivery_note") {
      const toCollect =
        s.payment.state === "paid"
          ? "Déjà payée : rien à encaisser."
          : s.payment.method === "cash_on_delivery"
            ? `À encaisser à la livraison : ${money(s.total_xof)}${
                s.delivery.fee_status === "to_confirm" ? " (frais de livraison à confirmer)" : ""
              }.`
            : "Paiement : vérifier l'état avec l'équipe avant remise.";
      doc.font("body").fontSize(9.5).text(toCollect, PAGE.margin, doc.y, { width: CONTENT_WIDTH });
      doc.y += 22;
      const boxTop = doc.y;
      for (const [i, who] of [
        "Remis par (nom, signature)",
        "Reçu par le client (nom, signature, date)",
      ].entries()) {
        const x = PAGE.margin + i * (half + 8);
        doc
          .rect(x, boxTop, half - 8, 64)
          .lineWidth(0.5)
          .strokeColor(COLORS.line)
          .stroke();
        label(doc, who, x + 10, boxTop + 9, half - 28);
      }
      doc.y = boxTop + 74;
    }
    if (s.customer_note) {
      doc.y += 6;
      field(doc, "Note du client", s.customer_note, PAGE.margin, doc.y, CONTENT_WIDTH);
    }
  }

  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i += 1) {
    doc.switchToPage(range.start + i);
    footer(doc, document, i + 1, range.count);
  }
  doc.end();
  return done;
}
