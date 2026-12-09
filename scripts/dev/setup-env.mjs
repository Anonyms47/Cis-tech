#!/usr/bin/env node
/**
 * Prépare `.env.local` pour le développement local (automatisation D-027).
 * - Ne remplace JAMAIS une valeur existante : ajoute seulement les clés absentes.
 * - Secrets générés aléatoirement (crypto), jamais affichés.
 * - Refuse de s'exécuter si APP_ENV vaut autre chose que development.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const file = path.resolve(import.meta.dirname, "../../.env.local");
const current = existsSync(file) ? readFileSync(file, "utf8") : "";
const keys = new Map(
  current
    .split("\n")
    .map((line) => line.match(/^([A-Z0-9_]+)=(.*)$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
if (keys.has("APP_ENV") && keys.get("APP_ENV") !== "development") {
  console.error("APP_ENV n'est pas « development » dans .env.local : aucune modification.");
  process.exit(1);
}
const secret = () => randomBytes(36).toString("base64url");
const port = process.env.CIS_DEV_DB_PORT ?? "54330";
const defaults = {
  APP_ENV: "development",
  DEMO_MODE: "true",
  DATABASE_URL: `postgres://app_server@127.0.0.1:${port}/cistech`,
  ORDER_TOKEN_SECRET: secret(),
  SESSION_SECRET: secret(),
  DEMO_STAFF_PASSWORD: secret().slice(0, 20),
};
const added = [];
let out = current && !current.endsWith("\n") ? `${current}\n` : current;
for (const [key, value] of Object.entries(defaults)) {
  if (keys.has(key) && keys.get(key) !== "") continue;
  if (keys.has(key)) out = out.replace(new RegExp(`^${key}=.*$`, "m"), `${key}=${value}`);
  else out += `${key}=${value}\n`;
  added.push(key);
}
writeFileSync(file, out, { mode: 0o600 });
console.log(
  added.length
    ? `.env.local : ${added.join(", ")} ajouté(s). Mot de passe d'équipe fictif : voir DEMO_STAFF_PASSWORD dans .env.local.`
    : ".env.local déjà complet : aucune modification.",
);
