import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Variables du fichier .env.local généré par `pnpm env:dev` (secrets ALÉATOIRES locaux,
 * jamais versionnés). Lues ici car le lanceur Playwright ne charge pas .env.local ;
 * la valeur n'est jamais affichée.
 */
export function localEnv(name: string): string {
  if (process.env[name]) return process.env[name] ?? "";
  const file = resolve(process.cwd(), ".env.local");
  if (!existsSync(file)) throw new Error(".env.local absent : exécuter `pnpm env:dev`.");
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const index = line.indexOf("=");
    if (index > 0 && line.slice(0, index).trim() === name) return line.slice(index + 1).trim();
  }
  throw new Error(`${name} absent de .env.local`);
}
