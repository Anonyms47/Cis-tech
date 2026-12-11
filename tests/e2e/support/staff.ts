import { randomUUID } from "node:crypto";

import { expect, type Page } from "@playwright/test";
import postgres from "postgres";

import { localEnv } from "./local-env";

export type DemoRole = "direction" | "gestion" | "commandes" | "catalogue" | "service-client";

/** Adresse source distincte par connexion : les compteurs anti-bourrage restent isolés. */
export async function withFreshAddress(page: Page) {
  const n = () => Math.floor(Math.random() * 250) + 1;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${n()}.${n()}.${n()}` });
}

export async function loginAs(page: Page, role: DemoRole, path = "/admin") {
  await withFreshAddress(page);
  await page.goto(`/admin/connexion?suite=${encodeURIComponent(path)}`);
  await page.getByLabel("Adresse e-mail professionnelle").fill(`${role}@demo.cis-tech.invalid`);
  await page.getByLabel("Mot de passe").fill(localEnv("DEMO_STAFF_PASSWORD"));
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(new RegExp(`${path.replace(/[/?]/g, "\\$&")}$`));
  await waitForConsole(page);
}

/**
 * Attend l'hydratation de la console : un clic ou un raccourci envoyé avant que React ait
 * branché ses gestionnaires est perdu (observé en CI sous charge). La palette de recherche,
 * montée dans le layout de toute page de la console, pose `data-ready` une fois prête.
 */
export async function waitForConsole(page: Page) {
  await page.locator("dialog[data-ready]").waitFor({ state: "attached" });
}

/**
 * Crée une commande FICTIVE isolée par le moteur réel (`private.place_order`), sur un
 * article en stock : chaque test dispose de sa propre commande, sans dépendre des autres.
 */
export async function createDemoOrder(quantity = 1): Promise<{ number: string; sku: string }> {
  const sql = postgres(localEnv("DATABASE_URL"), { max: 1, onnotice: () => undefined });
  try {
    return await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', '{"role":"service_role"}', true)`;
      await tx.unsafe("set local role service_role");
      const [variant] = await tx<{ id: string; sku: string }[]>`
        select v.id, v.sku from public.product_variants v
        join public.products p on p.id = v.product_id
        join public.inventory_levels il on il.variant_id = v.id
        where p.status = 'active' and v.status = 'active' and il.available >= ${quantity + 2}
        order by il.available desc, v.sku limit 1`;
      if (!variant) throw new Error("aucun article en stock pour le test");
      const key = `e2e-admin-${randomUUID()}`;
      const payload = {
        lines: [{ variant_id: variant.id, quantity }],
        contact: { name: "[DÉMO] Client E2E", phone: "+221770000150" },
        delivery: { district: "Plateau", landmark: "[DÉMO] Repère de test" },
        payment_method: "cash_on_delivery",
      };
      const [created] = await tx<{ id: string }[]>`
        select (private.place_order(${tx.json(payload)}, ${key}, ${"e".repeat(64)}, true) ->> 'order_id') as id`;
      const [order] = await tx<{ order_number: string }[]>`
        select order_number from public.orders where id = ${created?.id ?? ""}::uuid`;
      return { number: order?.order_number ?? "", sku: variant.sku };
    });
  } finally {
    await sql.end();
  }
}

/** Référence d'un article vendable avec au moins `min` unités disponibles (données fictives). */
export async function pickInStockSku(min = 3): Promise<string> {
  const sql = postgres(localEnv("DATABASE_URL"), { max: 1, onnotice: () => undefined });
  try {
    return await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', '{"role":"service_role"}', true)`;
      await tx.unsafe("set local role service_role");
      const [row] = await tx<{ sku: string }[]>`
        select v.sku from public.product_variants v
        join public.products p on p.id = v.product_id
        join public.inventory_levels il on il.variant_id = v.id
        where p.status = 'active' and v.status = 'active' and il.available >= ${min}
        order by il.available desc, v.sku limit 1`;
      if (!row) throw new Error("aucun article en stock pour le test");
      return row.sku;
    });
  } finally {
    await sql.end();
  }
}

const PROJECT_SLOTS = [
  "desktop-chromium",
  "desktop-firefox",
  "desktop-webkit",
  "mobile-android",
  "mobile-iphone",
];

/**
 * Article RÉSERVÉ à un test de stock pour un navigateur donné : les autres tests prennent
 * l'article le plus fourni (`order by available desc`), celui-ci exclut les dix plus fournis et
 * décale selon le projet, pour que deux navigateurs en parallèle ne modifient jamais le même.
 */
export async function pickIsolatedSku(projectName: string): Promise<string> {
  const slot = Math.max(0, PROJECT_SLOTS.indexOf(projectName));
  const sql = postgres(localEnv("DATABASE_URL"), { max: 1, onnotice: () => undefined });
  try {
    return await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', '{"role":"service_role"}', true)`;
      await tx.unsafe("set local role service_role");
      const [row] = await tx<{ sku: string }[]>`
        select v.sku from public.product_variants v
        join public.products p on p.id = v.product_id
        join public.inventory_levels il on il.variant_id = v.id
        where p.status = 'active' and v.status = 'active' and il.available >= 1
          and v.id not in (
            select variant_id from public.inventory_levels order by available desc limit 10)
        order by v.sku offset ${slot} limit 1`;
      if (!row) throw new Error("aucun article en stock pour le test");
      return row.sku;
    });
  } finally {
    await sql.end();
  }
}
