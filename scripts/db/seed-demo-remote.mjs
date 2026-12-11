#!/usr/bin/env node
/**
 * Chargement initial de la DÉMONSTRATION distante : catalogue observé + stock fictif.
 * Les commandes fictives (30_demo_orders.sql) exigent le propriétaire des tables : non chargées.
 *
 * Ne fait rien sauf si SEED_DEMO_ON_BUILD=true ET DEMO_MODE=true ET APP_ENV=preview, et seulement
 * si la base ne contient encore aucun produit. Lancé avant `next build` sur Vercel : la connexion
 * (DATABASE_URL) reste dans l'environnement Vercel, aucun mot de passe ne transite ailleurs.
 * Les écritures se font sous le rôle `service_role`, dans une transaction par fichier.
 */
import { readFileSync } from "node:fs";
import postgres from "postgres";

const env = process.env;
if (env.SEED_DEMO_ON_BUILD !== "true") process.exit(0);
if (env.DEMO_MODE !== "true" || env.APP_ENV !== "preview") {
  console.error("seed: refusé hors démonstration (DEMO_MODE=true et APP_ENV=preview requis).");
  process.exit(1);
}
if (!env.DATABASE_URL) {
  console.error("seed: DATABASE_URL absent.");
  process.exit(1);
}

const files = ["supabase/seeds/10_catalog_observed.sql", "supabase/seeds/20_demo_operations.sql"];
const sql = postgres(env.DATABASE_URL, { max: 1, prepare: false, onnotice: () => undefined });
try {
  const asService = (fn) =>
    sql.begin(async (tx) => {
      await tx.unsafe("set local role service_role");
      return fn(tx);
    });
  const [{ n }] = await asService((tx) => tx`select count(*)::int as n from public.products`);
  if (n > 0) {
    console.log(`seed: catalogue déjà chargé (${n} produits), rien à faire.`);
  } else {
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      await asService((tx) => tx.unsafe(text));
      console.log(`seed: ${file} chargé.`);
    }
    const rows = await asService(
      (tx) => tx`
      select (select count(*)::int from public.products) as produits,
             (select count(*)::int from public.product_variants) as variantes,
             (select count(*)::int from public.orders where is_demo) as commandes_fictives`,
    );
    console.log("seed: terminé", rows[0]);
  }
} finally {
  await sql.end();
}
