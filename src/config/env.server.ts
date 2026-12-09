import "server-only";

import { parseEnv, type Env } from "./env.schema";

/**
 * Environnement validé, accessible uniquement côté serveur.
 * Toute lecture de `process.env` côté serveur doit passer par ce module.
 */
let cached: Env | undefined;

export function getServerEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
