/**
 * Normalise le dernier instantané (data/catalog/snapshots/*) vers le schéma du dossier maître
 * (docs/master/data/catalog.schema.json) et télécharge, en lecture seule, les images hébergées
 * sur le domaine officiel. Les images de domaines tiers (Pinterest, Google) ne sont PAS
 * téléchargées : droits inconnus → `restricted`.
 *
 * Règles : aucune valeur inventée (inconnu = null / "unknown"), libellés exacts conservés,
 * description = lignes exactes de la source, aucune spécification déduite d'un nom ou d'une image.
 *
 * Usage : node scripts/catalog/normalize-official.mjs [--offline]
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const ORIGIN = "https://www.cis-tech.store";
const root = path.resolve(import.meta.dirname, "../..");
const snapRoot = path.join(root, "data/catalog/snapshots");
const snapshot = (await readdir(snapRoot)).sort().at(-1);
if (!snapshot) throw new Error("Aucun instantané : lancer extract-official.mjs");
const snapDir = path.join(snapRoot, snapshot);
const { PRODUCTS, COLLECTIONS, STORE_CONFIG } = JSON.parse(
  await readFile(path.join(snapDir, "config-data.json"), "utf8"),
);
const meta = JSON.parse(await readFile(path.join(snapDir, "meta.json"), "utf8"));
const observedAt = meta.startedAt;
const offline = process.argv.includes("--offline");
const mediaDir = path.join(root, "public/images/catalog");
await mkdir(mediaDir, { recursive: true });

export function slugify(value) {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " et ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const absolute = (src) => (src ? new URL(src.trim(), `${ORIGIN}/`).href : null);
const isOfficial = (url) => new URL(url).hostname === "www.cis-tech.store";

/** Télécharge une image du domaine officiel (GET), stockage adressé par contenu. */
const mediaIndex = {};
async function fetchMedia(url) {
  if (mediaIndex[url]) return mediaIndex[url];
  const ext = (path.extname(new URL(url).pathname) || ".bin").toLowerCase();
  const indexFile = path.join(snapDir, "media-index.json");
  if (offline && existsSync(indexFile)) {
    const idx = JSON.parse(await readFile(indexFile, "utf8"));
    return (mediaIndex[url] = idx[url] ?? null);
  }
  const res = await fetch(url, { headers: { "user-agent": "catalog-reader (lecture seule)" } });
  if (!res.ok) return (mediaIndex[url] = { status: res.status, file: null });
  const buf = Buffer.from(await res.arrayBuffer());
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const type = res.headers.get("content-type") ?? "";
  if (!/^image\/(png|jpeg|webp|gif|avif)/.test(type))
    return (mediaIndex[url] = { status: res.status, file: null, rejected: `type ${type}` });
  const file = `${sha256.slice(0, 16)}${ext === ".jpeg" ? ".jpg" : ext}`;
  await writeFile(path.join(mediaDir, file), buf);
  return (mediaIndex[url] = { status: res.status, file, sha256, bytes: buf.length, type });
}

const slugs = new Set();
const idCount = PRODUCTS.reduce((m, p) => m.set(p.id, (m.get(p.id) ?? 0) + 1), new Map());
const catalog = [];
const report = {
  snapshot,
  observedAt,
  sourceRecords: PRODUCTS.length,
  issues: [],
  images: { official: 0, thirdParty: 0, downloaded: 0, failed: 0 },
};

for (const [index, p] of PRODUCTS.entries()) {
  const name = p.name.trim();
  let slug = slugify(name);
  if (slugs.has(slug)) slug = `${slug}-${p.id}`;
  slugs.add(slug);
  const src = `config.js PRODUCTS[${index}]`;
  const prov = (field) => ({ source: `${ORIGIN}/config.js`, path: `${src}.${field}`, observedAt });

  const imageRefs = [];
  const addImage = async (raw, alt) => {
    const url = absolute(raw);
    if (!url) return null;
    const official = isOfficial(url);
    const entry = { url, alt, usagePermission: official ? "unknown" : "restricted" };
    if (official) {
      report.images.official++;
      const m = await fetchMedia(url);
      if (m?.file) report.images.downloaded++;
      else {
        report.images.failed++;
        report.issues.push({
          sourceId: String(p.id),
          name,
          issue: "image_indisponible",
          url,
          detail: m,
        });
      }
      entry.localFile = m?.file ?? null;
    } else report.images.thirdParty++;
    if (!imageRefs.some((i) => i.url === url)) imageRefs.push(entry);
    return entry;
  };

  await addImage(p.image, name);
  const variants = [];
  for (const v of p.variants ?? []) {
    const img = await addImage(v.image, `${name} — ${v.label}`);
    variants.push({
      axis: "couleur",
      label: v.label.trim(),
      swatch: v.color ?? null,
      imageUrl: img?.url ?? null,
    });
  }
  for (const m of p.models ?? []) variants.push({ axis: "modele", label: m.trim() });
  const compatibility = (p.models ?? []).map((m) => ({
    device: m.trim(),
    status: "declared_by_source",
  }));

  if (idCount.get(p.id) > 1)
    report.issues.push({
      sourceId: String(p.id),
      name,
      issue: "identifiant_source_en_double",
      detail: "dédoublonnage par identifiant + slug",
    });
  if (name !== p.name)
    report.issues.push({ sourceId: String(p.id), name, issue: "espaces_superflus_dans_le_nom" });
  if (!imageRefs.some((i) => i.usagePermission !== "restricted"))
    report.issues.push({ sourceId: String(p.id), name, issue: "aucune_image_du_domaine_officiel" });

  // Les images tierces ne sont jamais des fichiers locaux : pas de champ localFile.
  catalog.push({
    sourceId: String(p.id),
    name,
    slug,
    sourceUrl: `${ORIGIN}/produits.html`,
    sourceVerifiedAt: observedAt,
    category: p.category ?? null,
    priceXOF: Number.isInteger(p.price) ? p.price : null,
    description: Array.isArray(p.description) ? p.description.join("\n") : (p.description ?? null),
    images: imageRefs,
    specifications: {},
    variants,
    compatibility,
    availability: "unknown",
    warranty: null,
    verificationStatus: "observed",
    fieldProvenance: {
      name: prov("name"),
      priceXOF: prov("price"),
      category: prov("category"),
      description: prov("description"),
      images: prov("image|variants[].image"),
      variants: prov("variants|models"),
      compatibility: {
        ...prov("models"),
        note: "Modèles proposés au choix par le vendeur ; compatibilité déclarée, non vérifiée.",
      },
      availability: { note: "Aucune disponibilité affichée par la source." },
      warranty: { note: "Aucune garantie affichée par la source." },
      specifications: { note: "Aucune caractéristique structurée publiée ; rien n'est déduit." },
    },
  });
}

// Même fichier image utilisé par des produits différents : risque d'image non spécifique au SKU.
const byFile = new Map();
for (const p of catalog)
  for (const i of p.images)
    if (i.localFile)
      byFile.set(
        i.localFile,
        new Set([...(byFile.get(i.localFile) ?? []), p.sourceId + " " + p.name]),
      );
for (const [file, owners] of byFile)
  if (owners.size > 1)
    report.issues.push({ issue: "image_partagee_entre_produits", file, products: [...owners] });

const collections = COLLECTIONS.map((c, i) => ({
  label: c.name.trim(),
  category: c.category,
  image: absolute(c.image),
  products: catalog.filter((p) => p.category === c.category).length,
  provenance: { source: `${ORIGIN}/config.js`, path: `COLLECTIONS[${i}]`, observedAt },
}));
for (const c of collections)
  if (c.image && isOfficial(c.image)) c.localFile = (await fetchMedia(c.image))?.file ?? null;
const orphanCategories = [...new Set(catalog.map((p) => p.category))].filter(
  (c) => !collections.some((k) => k.category === c),
);

report.uniqueProducts = catalog.length;
report.uniqueSlugs = slugs.size;
report.collections = collections.length;
report.orphanCategories = orphanCategories;
report.priceRangeXOF = [
  Math.min(...catalog.map((p) => p.priceXOF)),
  Math.max(...catalog.map((p) => p.priceXOF)),
];
report.store = { name: STORE_CONFIG.name, tagline: STORE_CONFIG.tagline };

const outDir = path.join(root, "data/catalog");
await writeFile(
  path.join(outDir, "catalog.products.json"),
  JSON.stringify(catalog, null, 2) + "\n",
);
await writeFile(
  path.join(outDir, "catalog.collections.json"),
  JSON.stringify(collections, null, 2) + "\n",
);
await writeFile(
  path.join(outDir, "extraction-report.json"),
  JSON.stringify(report, null, 2) + "\n",
);
if (!offline)
  await writeFile(path.join(snapDir, "media-index.json"), JSON.stringify(mediaIndex, null, 2));
console.log(JSON.stringify({ ...report, issues: report.issues.length }, null, 2));
