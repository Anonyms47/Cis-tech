import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { BRAND_ASSETS } from "@/components/brand/brand-assets.generated";
import { resolveLogoAsset } from "@/components/brand/logo";

const root = new URL("../../", import.meta.url);

/** Dimensions réelles lues dans l'en-tête IHDR du PNG. */
function pngSize(path: URL): { width: number; height: number } {
  const buffer = readFileSync(path);
  expect(buffer.subarray(1, 4).toString()).toBe("PNG");
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

describe("ressources de marque", () => {
  it.each(Object.entries(BRAND_ASSETS))("%s existe avec les dimensions déclarées", (_id, asset) => {
    const file = new URL(`public${asset.src}`, root);
    expect(existsSync(file)).toBe(true);
    expect(pngSize(file)).toEqual({ width: asset.width, height: asset.height });
  });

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

  it("le composant Logo ne sélectionne jamais une variante d'exploration ou de référence", () => {
    for (const variant of ["full", "symbol", "badge"] as const) {
      for (const surface of ["light", "dark"] as const) {
        expect(resolveLogoAsset(variant, surface).status).toBe("provisional");
      }
    }
  });

  it("aucune variante rejetée (03 hexagone, 06 compact) n'est publiée", () => {
    const manifest = readFileSync(new URL("public/brand/manifest.json", root), "utf8");
    expect(manifest).not.toMatch(/03-embleme-noir|06-logo-compact/);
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
