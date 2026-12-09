import { parseEnv, type Env, type EnvSource } from "@/config/env.schema";

/** Magasin de limitation fictif, requis par le schéma en production et pour le « réel ». */
export const TEST_RATE_LIMIT_STORE = {
  RATE_LIMIT_REDIS_REST_URL: "https://redis.example.test",
  RATE_LIMIT_REDIS_REST_TOKEN: "jeton-de-test",
} as const;

/** Environnement de test minimal et valide, surchargeable. */
export function makeEnv(overrides: EnvSource = {}): Env {
  return parseEnv({ APP_ENV: "development", ...overrides });
}
