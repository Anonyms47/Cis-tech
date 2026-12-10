import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Logo des documents : le lockup horizontal GÉNÉRÉ par `scripts/brand/build_brand_marks.py`
 * (géométrie de référence unique), lu tel quel. Aucune copie retouchée à la main : seuls les
 * tracés (`d`), leur couleur et leur règle de remplissage sont extraits pour pdfkit.
 */

export interface VectorLogo {
  width: number;
  height: number;
  paths: { d: string; fill: string; evenOdd: boolean }[];
}

export const DOCUMENT_LOGO_FILE = path.join(
  process.cwd(),
  "public/brand/marks/horizontal-lockup-obsidian.svg",
);

export function parseVectorLogo(svg: string): VectorLogo {
  const viewBox = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  if (!viewBox?.[1] || !viewBox[2]) throw new Error("logo : viewBox introuvable");
  const paths = [...svg.matchAll(/<path\b([^>]*)\/>/g)].map((match) => {
    const attributes = match[1] ?? "";
    const attr = (name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(attributes)?.[1];
    const d = attr("d");
    const fill = attr("fill");
    if (!d || !fill || !/^#[0-9a-f]{6}$/i.test(fill)) throw new Error("logo : tracé incomplet");
    return { d, fill, evenOdd: attr("fill-rule") === "evenodd" };
  });
  if (paths.length === 0) throw new Error("logo : aucun tracé");
  return { width: Number(viewBox[1]), height: Number(viewBox[2]), paths };
}

let cached: Promise<VectorLogo> | null = null;

export function loadDocumentLogo(): Promise<VectorLogo> {
  cached ??= readFile(DOCUMENT_LOGO_FILE, "utf8").then(parseVectorLogo);
  return cached;
}
