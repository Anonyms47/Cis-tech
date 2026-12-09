/**
 * Extraction EN LECTURE SEULE du catalogue public de https://www.cis-tech.store/.
 *
 * - Navigateur Chromium réel (JavaScript actif), uniquement des pages publiques.
 * - Aucune soumission de formulaire, aucun clic d'achat, aucun accès privé.
 * - Les données du site sont traitées comme des DONNÉES : rien n'est exécuté hors du navigateur.
 * - Sortie : data/catalog/snapshots/<horodatage>/ (brut + journal réseau) — jamais d'écrasement.
 *
 * Usage : node scripts/catalog/extract-official.mjs
 */
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";

const ORIGIN = "https://www.cis-tech.store";
const PAGES = ["index.html", "produits.html", "collections.html", "apropos.html"];
const root = path.resolve(import.meta.dirname, "../..");
const startedAt = new Date();
const stamp = startedAt.toISOString().replace(/[:.]/g, "-");
const outDir = path.join(root, "data/catalog/snapshots", stamp);
await mkdir(outDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/140 catalog-reader (lecture seule)",
  locale: "fr-SN",
  timezoneId: "Africa/Dakar",
});
const network = [];
const pages = {};
try {
  for (const name of PAGES) {
    const page = await context.newPage();
    // Lecture seule : toute requête autre que GET est bloquée.
    await page.route("**/*", (route) =>
      route.request().method() === "GET" ? route.continue() : route.abort(),
    );
    page.on("response", (r) =>
      network.push({
        page: name,
        url: r.url(),
        status: r.status(),
        type: r.request().resourceType(),
      }),
    );
    const res = await page.goto(`${ORIGIN}/${name}`, { waitUntil: "networkidle", timeout: 60_000 });
    const html = await page.content();
    const info = await page.evaluate(() => ({
      title: document.title,
      text: document.body.innerText,
      productCards: document.querySelectorAll(".product-card").length,
      collectionCards: document.querySelectorAll(".collection-card, [class*='collection'] a")
        .length,
    }));
    pages[name] = {
      url: `${ORIGIN}/${name}`,
      status: res?.status() ?? null,
      fetchedAt: new Date().toISOString(),
      sha256: createHash("sha256").update(html).digest("hex"),
      ...info,
    };
    if (name === "produits.html") {
      // Variables globales déclarées par config.js (lues, jamais modifiées).
      const data = await page.evaluate(() =>
        JSON.parse(
          JSON.stringify({
            STORE_CONFIG,
            COLLECTIONS,
            PRODUCTS,
          }),
        ),
      );
      await writeFile(path.join(outDir, "config-data.json"), JSON.stringify(data, null, 2));
      pages[name].productsInData = data.PRODUCTS.length;
    }
    await page.close();
  }
} finally {
  await browser.close();
}

await writeFile(path.join(outDir, "pages.json"), JSON.stringify(pages, null, 2));
await writeFile(path.join(outDir, "network.json"), JSON.stringify(network, null, 2));
await writeFile(
  path.join(outDir, "meta.json"),
  JSON.stringify(
    {
      origin: ORIGIN,
      startedAt: startedAt.toISOString(),
      finishedAt: new Date().toISOString(),
      mode: "read-only GET",
    },
    null,
    2,
  ),
);
console.log(`Instantané : ${path.relative(root, outDir)}`);
for (const [n, p] of Object.entries(pages))
  console.log(
    `  ${n.padEnd(18)} HTTP ${p.status}  cartes produit ${p.productCards}${p.productsInData ? `  produits (données) ${p.productsInData}` : ""}`,
  );
