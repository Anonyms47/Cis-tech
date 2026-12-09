import { parseEnv, type Env, type EnvSource } from "@/config/env.schema";

/** Environnement de test minimal et valide, surchargeable. */
export function makeEnv(overrides: EnvSource = {}): Env {
  return parseEnv({ APP_ENV: "development", ...overrides });
}
