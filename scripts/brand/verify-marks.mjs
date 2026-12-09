#!/usr/bin/env node
/**
 * CIS-TECH — Vérification des marques vectorielles par rapport aux références raster.
 *
 * Les SVG sont rendus par Chromium (moteur réel du navigateur, pas un modèle Python),
 * binarisés, alignés sur la boîte englobante de l'encre de la référence (échelle uniforme,
 * centres alignés) puis comparés pixel à pixel :
 *   IoU = |A ∩ B| / |A ∪ B|  (1 = superposition parfaite).
 *
 * Sorties : docs/brand/verification/*.png (superpositions) et results.json.
 *   noir = commun · rouge = référence seule · bleu = reconstruction seule
 *
 * Usage : pnpm brand:verify
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const root = new URL("../../", import.meta.url);
const outDir = new URL("docs/brand/verification/", root);

async function dataUrl(relative, mime) {
  const bytes = await readFile(new URL(relative, root));
  return `data:${mime};base64,${bytes.toString("base64")}`;
}

/**
 * hide : rôles SVG masqués ; cutRows : lignes de la référence ignorées (à partir de).
 * crop : sous-rectangle de la référence [x, y, w, h].
 */
const COMPARISONS = [
  {
    id: "symbol-vs-original",
    label: "Brand Symbol / emblème du logo ORIGINAL (référence prioritaire)",
    svg: "public/brand/marks/brand-symbol-obsidian.svg",
    ref: "brand-source/original-pack/Reference/logo-original-site.png",
    crop: [245, 580, 175, 170],
    upscale: 4,
  },
  {
    id: "symbol-vs-variant-01",
    label: "Brand Symbol / emblème de la variante 01",
    svg: "public/brand/marks/brand-symbol-obsidian.svg",
    ref: "public/brand/symbols/symbol-on-light.png",
    upscale: 1,
  },
  {
    id: "signature-vs-original",
    label: "Full Signature (hors slogan) / lockup ORIGINAL (hors slogan)",
    svg: "public/brand/marks/full-signature-obsidian.svg",
    hide: ["slogan"],
    ref: "brand-source/original-pack/Reference/logo-original-site.png",
    crop: [80, 210, 500, 306],
    upscale: 3,
  },
  {
    id: "signature-vs-variant-01",
    label: "Full Signature (hors slogan) / variante 01 (hors slogan)",
    svg: "public/brand/marks/full-signature-obsidian.svg",
    hide: ["slogan"],
    ref: "public/brand/logos/logo-primary-on-light.png",
    crop: [0, 0, 1282, 790],
    upscale: 1,
    // Correspondance mesurée (emblème : centre x = 640 px, sommet y = 3 px, 2,46 px/unité) :
    // la cuvette inférieure est coupée par le slogan dans la variante, un recalage
    // automatique sur la boîte englobante serait biaisé.
    map: { x: 640, y: 3, scale: 2.46 },
  },
];

async function main() {
  await mkdir(outDir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent("<!doctype html><html><body></body></html>");
  const results = [];

  for (const cmp of COMPARISONS) {
    const svgText = await readFile(new URL(cmp.svg, root), "utf8");
    const hidden = (cmp.hide ?? []).map((r) => `[data-role="${r}"]{display:none}`).join("");
    const svg = svgText.replace("<title>", `<style>${hidden}</style><title>`);
    const ref = await dataUrl(cmp.ref, "image/png");
    const viewBox = /viewBox="([^"]+)"/.exec(svgText)[1].split(" ").map(Number);

    const result = await page.evaluate(
      async ({ svg, ref, crop, upscale, map, viewBox }) => {
        const load = (src) =>
          new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = src;
          });

        const refImg = await load(ref);
        const [cx, cy, cw, ch] = crop ?? [0, 0, refImg.width, refImg.height];
        const W = cw * upscale;
        const H = ch * upscale;
        const canvas = new OffscreenCanvas(W, H);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });

        // Masque d'encre : pixel sombre ET opaque (fonds blancs opaques ou transparents).
        const inkMask = () => {
          const { data } = ctx.getImageData(0, 0, W, H);
          const mask = new Uint8Array(W * H);
          for (let i = 0; i < W * H; i++) {
            const [r, g, b, a] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2], data[i * 4 + 3]];
            const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            mask[i] = a > 128 && lum < 128 ? 1 : 0;
          }
          return mask;
        };
        const bbox = (mask) => {
          let x0 = W,
            y0 = H,
            x1 = -1,
            y1 = -1;
          for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++)
              if (mask[y * W + x]) {
                if (x < x0) x0 = x;
                if (x > x1) x1 = x;
                if (y < y0) y0 = y;
                if (y > y1) y1 = y;
              }
          return { x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
        };

        ctx.imageSmoothingQuality = "high";
        ctx.clearRect(0, 0, W, H);
        ctx.drawImage(refImg, cx, cy, cw, ch, 0, 0, W, H);
        const refMask = inkMask();
        const rb = bbox(refMask);

        // Rendu SVG haute définition pour mesurer sa propre boîte d'encre.
        const svgUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
        const svgImg = await load(svgUrl);
        const probeW = 2000;
        const probeH = Math.round((svgImg.height / svgImg.width) * probeW);
        const probe = new OffscreenCanvas(probeW, probeH);
        const pctx = probe.getContext("2d", { willReadFrequently: true });
        pctx.drawImage(svgImg, 0, 0, probeW, probeH);
        const pd = pctx.getImageData(0, 0, probeW, probeH).data;
        let px0 = probeW,
          py0 = probeH,
          px1 = -1,
          py1 = -1;
        for (let y = 0; y < probeH; y++)
          for (let x = 0; x < probeW; x++)
            if (pd[(y * probeW + x) * 4 + 3] > 128) {
              if (x < px0) px0 = x;
              if (x > px1) px1 = x;
              if (y < py0) py0 = y;
              if (y > py1) py1 = y;
            }
        const sw = px1 - px0 + 1;
        const sh = py1 - py0 + 1;
        let dw, dh, dx, dy;
        if (map) {
          // 1 unité SVG = map.scale px de référence ; origine des unités = (map.x, map.y).
          const s = map.scale * upscale;
          dw = viewBox[2] * s;
          dh = viewBox[3] * s;
          dx = (map.x - cx) * upscale + viewBox[0] * s;
          dy = (map.y - cy) * upscale + viewBox[1] * s;
        } else {
          // Échelle uniforme : moyenne des rapports largeur / hauteur ; centres alignés.
          const scale = (rb.w / sw + rb.h / sh) / 2;
          dw = probeW * scale;
          dh = probeH * scale;
          dx = rb.x0 + rb.w / 2 - (px0 + sw / 2) * scale;
          dy = rb.y0 + rb.h / 2 - (py0 + sh / 2) * scale;
        }
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, W, H);
        ctx.drawImage(svgImg, dx, dy, dw, dh);
        const svgMask = inkMask();

        let inter = 0,
          union = 0,
          refOnly = 0,
          svgOnly = 0;
        const out = ctx.createImageData(W, H);
        for (let i = 0; i < W * H; i++) {
          const a = refMask[i],
            b = svgMask[i];
          if (a || b) union++;
          if (a && b) inter++;
          if (a && !b) refOnly++;
          if (!a && b) svgOnly++;
          const [r, g, bl] =
            a && b ? [0, 0, 0] : a ? [220, 0, 0] : b ? [0, 110, 255] : [255, 255, 255];
          out.data.set([r, g, bl, 255], i * 4);
        }
        ctx.putImageData(out, 0, 0);
        const blob = await canvas.convertToBlob({ type: "image/png" });
        const buffer = new Uint8Array(await blob.arrayBuffer());
        let binary = "";
        for (const byte of buffer) binary += String.fromCharCode(byte);
        return {
          iou: inter / union,
          refOnly: refOnly / union,
          svgOnly: svgOnly / union,
          aspectRatioDelta: sw / sh / (rb.w / rb.h) - 1,
          overlay: btoa(binary),
          size: [W, H],
        };
      },
      { svg, ref, crop: cmp.crop, upscale: cmp.upscale, map: cmp.map, viewBox },
    );

    await writeFile(new URL(`${cmp.id}.png`, outDir), Buffer.from(result.overlay, "base64"));
    const row = {
      id: cmp.id,
      label: cmp.label,
      iou: Number(result.iou.toFixed(4)),
      referenceOnly: Number(result.refOnly.toFixed(4)),
      reconstructionOnly: Number(result.svgOnly.toFixed(4)),
      aspectRatioDelta: Number(result.aspectRatioDelta.toFixed(4)),
      resolution: result.size,
    };
    results.push(row);
    console.log(
      `${row.id.padEnd(26)} IoU ${row.iou.toFixed(3)}  réf. seule ${(row.referenceOnly * 100).toFixed(1)} %  ` +
        `reconstr. seule ${(row.reconstructionOnly * 100).toFixed(1)} %  écart de proportions ${(row.aspectRatioDelta * 100).toFixed(1)} %`,
    );
  }

  await browser.close();
  await writeFile(new URL("results.json", outDir), `${JSON.stringify(results, null, 2)}\n`);
  console.log(`Superpositions : ${fileURLToPath(outDir)}`);
}

await main();
