/**
 * Génère `supabase/seeds/10_catalog_observed.sql` à partir du catalogue normalisé
 * (`data/catalog/catalog.products.json`, `catalog.collections.json`).
 *
 * - Déterministe : même entrée → même fichier (identifiants dérivés, ordre stable).
 * - Upsert par slug et SKU : un rejeu ne crée aucun doublon ; un champ vérifié n'est
 *   jamais remplacé par une valeur vide (coalesce sur les colonnes facultatives).
 * - Aucune valeur commerciale inventée : stock, coût, garantie, marque restent inconnus.
 * - Univers (D-031, provisoire) : regroupement visuel des 10 catégories du site.
 *
 * Usage : node scripts/catalog/build-catalog-sql.mjs
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const products = JSON.parse(
  readFileSync(path.join(root, "data/catalog/catalog.products.json"), "utf8"),
);
const collections = JSON.parse(
  readFileSync(path.join(root, "data/catalog/catalog.collections.json"), "utf8"),
);
const presentation = JSON.parse(
  readFileSync(path.join(root, "data/catalog/image-presentation.json"), "utf8"),
);
const report = JSON.parse(
  readFileSync(path.join(root, "data/catalog/extraction-report.json"), "utf8"),
);

const UNIVERSES = [
  { slug: "audio", name: "Audio", position: 1, categories: ["airpods", "casques"] },
  { slug: "energie", name: "Énergie", position: 2, categories: ["batterie externe et chargeurs"] },
  { slug: "eclairage", name: "Éclairage", position: 3, categories: ["led"] },
  {
    slug: "accessoires",
    name: "Accessoires",
    position: 4,
    categories: ["accessoire", "ipads", "ventilos", "montres", "trepieds"],
  },
  { slug: "coques", name: "Coques", position: 5, categories: ["coque"] },
];

const slugify = (v) =>
  v
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " et ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
const q = (v) => (v === null || v === undefined ? "null" : `'${String(v).replaceAll("'", "''")}'`);
const j = (v) => `${q(JSON.stringify(v))}::jsonb`;
/** UUID v4-compatible stable dérivé d'une clé (déterminisme des seeds). */
const uuid = (key) => {
  const h = createHash("sha256").update(`cis-tech:${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

/** Dimensions d'une image PNG ou JPEG lues dans l'en-tête (aucune dépendance). */
function dimensions(file) {
  const b = readFileSync(file);
  if (b.readUInt32BE(0) === 0x89504e47)
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i < b.length) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = b[i + 1];
      const len = b.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
        return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
      i += 2 + len;
    }
  }
  if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
    const chunk = b.toString("ascii", 12, 16);
    if (chunk === "VP8X")
      return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
  }
  throw new Error(`Dimensions illisibles : ${file}`);
}

const categoryLabel = Object.fromEntries(collections.map((c) => [c.category, c.label]));
const childSlug = (cat) => `cat-${slugify(categoryLabel[cat] ?? cat)}`;
const out = [];
const w = (s) => out.push(s);

w(`-- =====================================================================
-- CATALOGUE OBSERVÉ sur https://www.cis-tech.store/ — fichier GÉNÉRÉ, ne pas éditer.
-- Source : data/catalog/catalog.products.json (instantané ${report.snapshot}).
-- Régénérer : node scripts/catalog/build-catalog-sql.mjs
-- Données publiques observées : prix et libellés exacts. Stock, coût, garantie,
-- marque et caractéristiques techniques : INCONNUS (non renseignés ici).
-- SKU : identifiants INTERNES générés (la source n'en publie pas).
-- =====================================================================
`);

w("-- Univers (regroupement visuel provisoire, D-031) et catégories du site officiel.");
for (const u of UNIVERSES)
  w(`insert into public.categories (id, slug, name, position, is_universe) values (${q(uuid(`universe:${u.slug}`))}, ${q(u.slug)}, ${q(u.name)}, ${u.position}, true)
  on conflict (slug) do update set name = excluded.name, position = excluded.position, is_universe = true;`);
for (const u of UNIVERSES)
  for (const [i, cat] of u.categories.entries())
    w(`insert into public.categories (id, parent_id, slug, name, source_label, position) values (${q(uuid(`category:${cat}`))}, (select id from public.categories where slug = ${q(u.slug)}), ${q(childSlug(cat))}, ${q(categoryLabel[cat])}, ${q(cat)}, ${i + 1})
  on conflict (slug) do update set parent_id = excluded.parent_id, name = excluded.name, source_label = excluded.source_label;`);

w("\n-- Collections du site officiel (libellés exacts, ordre d'origine).");
for (const [i, c] of collections.entries())
  w(`insert into public.collections (id, slug, name, is_published, position) values (${q(uuid(`collection:${c.category}`))}, ${q(slugify(c.label))}, ${q(c.label)}, true, ${i + 1})
  on conflict (slug) do update set name = excluded.name, position = excluded.position;`);

const devices = new Map();
for (const p of products) for (const c of p.compatibility) devices.set(slugify(c.device), c.device);
w("\n-- Modèles d'appareils cités par la source (choix proposés à la vente).");
for (const [slug, name] of devices)
  w(
    `insert into public.device_models (id, slug, name, family) values (${q(uuid(`device:${slug}`))}, ${q(slug)}, ${q(name)}, ${q(name.split(" ")[0])}) on conflict (slug) do nothing;`,
  );

let variantCount = 0;
let imageCount = 0;
for (const [index, p] of products.entries()) {
  const pid = uuid(`product:${p.sourceId}:${p.slug}`);
  w(`\n-- [${p.sourceId}] ${p.name}`);
  w(`insert into public.products (id, slug, name, category_id, description, status, published_at, source_availability)
values (${q(pid)}, ${q(p.slug)}, ${q(p.name)}, (select id from public.categories where slug = ${q(childSlug(p.category))}),
  ${q(p.description)}, 'active', ${q(p.sourceVerifiedAt)}, ${q(p.availability)})
on conflict (slug) do update set name = excluded.name, category_id = excluded.category_id,
  description = coalesce(excluded.description, public.products.description),
  source_availability = excluded.source_availability;`);
  w(`insert into public.product_sources (product_id, source_system, source_id, source_url, observed_at, verification_status, field_provenance, raw)
values ((select id from public.products where slug = ${q(p.slug)}), 'cis-tech.store', ${q(p.sourceId)}, ${q(p.sourceUrl)}, ${q(p.sourceVerifiedAt)}, ${q(p.verificationStatus)}, ${j(p.fieldProvenance)}, ${j(p)})
on conflict (product_id) do update set observed_at = excluded.observed_at, verification_status = excluded.verification_status,
  field_provenance = excluded.field_provenance, raw = excluded.raw, imported_at = now();`);
  const collection = collections.find((c) => c.category === p.category);
  if (collection)
    w(
      `insert into public.collection_products (collection_id, product_id, position) values ((select id from public.collections where slug = ${q(slugify(collection.label))}), (select id from public.products where slug = ${q(p.slug)}), ${index + 1}) on conflict do nothing;`,
    );

  const colors = p.variants.filter((v) => v.axis === "couleur");
  const models = p.variants.filter((v) => v.axis === "modele");
  const combos = [];
  for (const c of colors.length ? colors : [null])
    for (const m of models.length ? models : [null]) combos.push({ c, m });
  for (const [n, { c, m }] of combos.entries()) {
    const options = {};
    if (c) options.couleur = c.label;
    if (m) options.modele = m.label;
    const name = [c?.label, m?.label].filter(Boolean).join(" · ") || "Standard";
    const sku =
      `CT-${p.sourceId}-${slugify(p.slug).toUpperCase().slice(0, 28)}-${String(n + 1).padStart(2, "0")}`.replace(
        /-+/g,
        "-",
      );
    w(`insert into public.product_variants (id, product_id, sku, name, options, price_xof, position, is_default)
values (${q(uuid(`variant:${sku}`))}, (select id from public.products where slug = ${q(p.slug)}), ${q(sku)}, ${q(name)}, ${j(options)}, ${p.priceXOF}, ${n}, ${n === 0})
on conflict (sku) do update set name = excluded.name, options = excluded.options, price_xof = excluded.price_xof, position = excluded.position;`);
    variantCount++;
  }

  // Images locales uniquement (domaine officiel) ; rattachées à la couleur quand elles en illustrent une.
  for (const [pos, img] of p.images.filter((i) => i.localFile).entries()) {
    const file = path.join(root, "public/images/catalog", img.localFile);
    const dim = dimensions(file);
    const sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
    const color = colors.find((c) => c.imageUrl === img.url);
    const variantSku = color
      ? `CT-${p.sourceId}-${slugify(p.slug).toUpperCase().slice(0, 28)}-${String(combos.findIndex((x) => x.c === color) + 1).padStart(2, "0")}`.replace(
          /-+/g,
          "-",
        )
      : null;
    w(`insert into public.product_images (id, product_id, variant_id, storage_path, alt_text, width, height, position, source_url, usage_permission, sha256, presentation)
values (${q(uuid(`image:${p.slug}:${img.url}`))}, (select id from public.products where slug = ${q(p.slug)}), ${variantSku ? `(select id from public.product_variants where sku = ${q(variantSku)})` : "null"},
  ${q(`catalog/${img.localFile}`)}, ${q((img.alt ?? p.name).slice(0, 250))}, ${dim.width}, ${dim.height}, ${pos}, ${q(img.url)}, ${q(img.usagePermission)}, ${q(sha256)}, ${q(presentation[img.localFile]?.presentation ?? "packshot")})
on conflict (id) do update set alt_text = excluded.alt_text, position = excluded.position, variant_id = excluded.variant_id, sha256 = excluded.sha256, presentation = excluded.presentation;`);
    imageCount++;
  }

  for (const c of p.compatibility)
    w(`insert into public.product_compatibility (product_id, device_model_id, status, evidence, source_url)
values ((select id from public.products where slug = ${q(p.slug)}), (select id from public.device_models where slug = ${q(slugify(c.device))}), 'confirmed',
  'Modèle proposé au choix pour ce produit sur le site officiel (déclaration du vendeur, non testée).', ${q(p.sourceUrl)})
on conflict (product_id, device_model_id) do nothing;`);
}

w(`
-- Synonymes de recherche (équivalences linguistiques, aucune information commerciale).
insert into public.search_synonyms (term, expansions) values
  ('powerbank', array['batterie externe', 'power bank']),
  ('power bank', array['batterie externe', 'powerbank']),
  ('batterie externe', array['power bank', 'powerbank']),
  ('type c', array['usb-c', 'usb c']),
  ('type-c', array['usb-c', 'usb c']),
  ('usb c', array['usb-c', 'type c']),
  ('ecouteurs', array['airpods', 'ecouteur']),
  ('ecouteur', array['airpods', 'ecouteurs']),
  ('oreillette', array['airpods', 'ecouteurs']),
  ('casque audio', array['casque']),
  ('ring light', array['lampe selfie', 'led']),
  ('lampe', array['led', 'lumiere']),
  ('trepied', array['trepieds', 'stabilisateur']),
  ('tripod', array['trepied', 'trepieds']),
  ('chargeur', array['charge', 'cable']),
  ('etui', array['coque']),
  ('housse', array['coque']),
  ('ventilo', array['ventilateur']),
  ('montre', array['watch']),
  ('stylet', array['pencil'])
on conflict (term) do update set expansions = excluded.expansions;
`);

mkdirSync(path.join(root, "supabase/seeds"), { recursive: true });
writeFileSync(path.join(root, "supabase/seeds/10_catalog_observed.sql"), out.join("\n") + "\n");
console.log(
  `supabase/seeds/10_catalog_observed.sql : ${products.length} produits, ${variantCount} variantes, ${imageCount} images, ${devices.size} appareils.`,
);
