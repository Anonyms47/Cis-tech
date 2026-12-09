import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { BRAND_ASSETS } from "@/components/brand/brand-assets.generated";
import { BRAND_MARKS } from "@/components/brand/brand-marks.generated";
import { MICRO_MARK_MAX_SIZE, resolveLogoMark } from "@/components/brand/logo";

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

/** Dimensions réelles lues dans l'en-tête IHDR du PNG. */
function pngSize(path: URL): { width: number; height: number } {
  const buffer = readFileSync(path);
  expect(buffer.subarray(1, 4).toString()).toBe("PNG");
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

const MARK_FILES: Record<string, keyof typeof BRAND_MARKS> = {
  "full-signature": "fullSignature",
  "horizontal-lockup": "horizontalLockup",
  "compact-signature": "compactSignature",
  "brand-symbol": "brandSymbol",
  "micro-mark": "microMark",
};

/** Un SVG servi publiquement ne doit contenir ni script, ni gestionnaire, ni ressource externe. */
function expectInertSvg(svg: string) {
  expect(svg.startsWith("<svg ")).toBe(true);
  expect(svg).not.toMatch(
    /<script|<foreignObject|<image|\son\w+=|javascript:|href=|@import|url\(http/i,
  );
}

describe("système de marque vectoriel", () => {
  it.each(Object.entries(MARK_FILES))("%s : fichiers Obsidian et blanc conformes", (slug, id) => {
    const mark = BRAND_MARKS[id];
    for (const [tone, color] of [
      ["obsidian", "#08090B"],
      ["white", "#FFFFFF"],
    ] as const) {
      const svg = read(`public/brand/marks/${slug}-${tone}.svg`);
      expectInertSvg(svg);
      expect(svg).toContain(`viewBox="${mark.viewBox}"`);
      expect(svg).toContain(`fill="${color}"`);
      expect(svg).toMatch(/<title>[^<]+<\/title>/);
    }
  });

  it("l'emblème est un octogone RÉGULIER (géométrie de l'original préservée)", () => {
    const outline = BRAND_MARKS.brandSymbol.elements[0]?.d ?? "";
    const first = outline.slice(0, outline.indexOf("Z"));
    const points = [...first.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [
      Number(m[1]),
      Number(m[2]),
    ]);
    expect(points).toHaveLength(8);
    for (const [x = 0, y = 0] of points) {
      expect(Math.hypot(x - 100, y - 100)).toBeCloseTo(100, 1);
    }
    // Sommet en haut, comme sur le logo original.
    expect(points[0]).toEqual([100, 0]);
  });

  it("le Motion Mark expose ses parties animables", () => {
    const svg = read("public/brand/marks/motion-mark.svg");
    expectInertSvg(svg);
    for (const part of ["octagon", "bandTop", "bandBottom", "linkLeft", "linkRight", "letter"]) {
      expect(svg).toContain(`data-part="${part}"`);
    }
  });

  it("le favicon SVG est inerte et s'adapte au thème", () => {
    const svg = read("public/brand/favicons/favicon.svg");
    expectInertSvg(svg);
    expect(svg).toContain("prefers-color-scheme:dark");
  });

  it("toutes les marques sont provisoires (aucune n'est présentée comme approuvée)", () => {
    for (const mark of Object.values(BRAND_MARKS)) expect(mark.status).toBe("provisional");
  });

  it(`le symbole bascule sur le Micro Mark à ≤ ${MICRO_MARK_MAX_SIZE} px`, () => {
    expect(resolveLogoMark("symbol", MICRO_MARK_MAX_SIZE)).toBe("microMark");
    expect(resolveLogoMark("symbol", MICRO_MARK_MAX_SIZE + 1)).toBe("brandSymbol");
    expect(resolveLogoMark("horizontal", 24)).toBe("horizontalLockup");
  });
});

describe("ressources de marque", () => {
  it.each(Object.entries(BRAND_ASSETS))(
    "dérivé raster historique %s : dimensions déclarées",
    (_id, asset) => {
      const file = new URL(`public${asset.src}`, root);
      expect(existsSync(file)).toBe(true);
      expect(pngSize(file)).toEqual({ width: asset.width, height: asset.height });
    },
  );

  it("les originaux n'ont pas été modifiés (SHA-256)", () => {
    const base = new URL("brand-source/original-pack/", root);
    const sums = readFileSync(new URL("SHA256SUMS", base), "utf8").trim().split("\n");
    expect(sums).toHaveLength(7);
    for (const line of sums) {
      const [hash, name] = line.split(/\s+/);
      const actual = createHash("sha256")
        .update(readFileSync(new URL(name ?? "", base)))
        .digest("hex");
      expect(actual, name).toBe(hash);
    }
  });

  it("aucune variante rejetée (03 hexagone, 06 compact) n'est publiée", () => {
    for (const manifest of ["public/brand/manifest.json", "public/brand/marks/manifest.json"]) {
      expect(read(manifest)).not.toMatch(/03-embleme-noir|06-logo-compact/);
    }
  });

  it.each([
    ["favicons/favicon-16.png", 16],
    ["favicons/favicon-32.png", 32],
    ["app-icons/apple-touch-icon.png", 180],
    ["app-icons/icon-192.png", 192],
    ["app-icons/icon-512.png", 512],
    ["app-icons/icon-maskable-512.png", 512],
  ])("icône %s carrée de %d px", (path, size) => {
    expect(pngSize(new URL(`public/brand/${path}`, root))).toEqual({ width: size, height: size });
  });
});
