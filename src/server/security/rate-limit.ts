import "server-only";

import { headers } from "next/headers";

import { isDatabaseRateLimitConfigured, isRedisRateLimitConfigured } from "@/config/env.schema";
import { getServerEnv } from "@/config/env.server";
import { logger } from "@/lib/logger";
import { asService, withActor } from "@/server/db/client";
import {
  checkRateLimit,
  MemoryRateLimitStore,
  RATE_LIMIT_RULES,
  RedisRestRateLimitStore,
  type RateLimitResult,
  type RateLimitRuleName,
  type RateLimitStore,
} from "@/lib/security/rate-limit";

let store: RateLimitStore | undefined;

/** Compteurs en base (D-059) : fonction `rate_limit_hit`, rôle serveur uniquement. */
class DatabaseRateLimitStore implements RateLimitStore {
  async increment(key: string, windowMs: number) {
    const rows = await withActor(
      asService,
      (tx) =>
        tx<{ hit_count: number; reset_at: Date }[]>`
        select hit_count, reset_at from public.rate_limit_hit(${key}, ${windowMs})`,
    );
    const row = rows[0];
    if (!row || !Number.isInteger(row.hit_count)) throw new Error("Réponse inattendue.");
    return { count: row.hit_count, resetAt: new Date(row.reset_at).getTime() };
  }
}

/** Magasin distribué s'il est configuré (Redis, sinon base) ; mémoire sinon (développement). */
function getStore(): RateLimitStore {
  if (store) return store;
  const env = getServerEnv();
  if (isDatabaseRateLimitConfigured(env) && !isRedisRateLimitConfigured(env)) {
    store = new DatabaseRateLimitStore();
  } else if (isRedisRateLimitConfigured(env)) {
    store = new RedisRestRateLimitStore({
      url: env.RATE_LIMIT_REDIS_REST_URL ?? "",
      token: env.RATE_LIMIT_REDIS_REST_TOKEN ?? "",
      prefix: `cis:rl:${env.APP_ENV}`,
    });
  } else {
    store = new MemoryRateLimitStore();
  }
  return store;
}

/**
 * Identifiant client PSEUDONYMISÉ : l'adresse IP n'est jamais stockée en clair dans le
 * magasin (SHA-256 tronqué). Derrière Vercel, `x-forwarded-for` est réécrit par la plateforme.
 */
async function pseudonym(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest).slice(0, 12), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

async function clientKey(): Promise<string> {
  const h = await headers();
  const ip =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "inconnu";
  return pseudonym(ip);
}

/**
 * À appeler en tête de toute Server Action ou Route Handler sensible.
 * `subject` (facultatif) restreint le compteur à une cible précise, par exemple le compte
 * visé par une connexion ; il est pseudonymisé comme l'adresse.
 */
export async function enforceRateLimit(
  rule: RateLimitRuleName,
  subject?: string,
): Promise<RateLimitResult> {
  const suffix = subject === undefined ? "" : `:${await pseudonym(subject.toLowerCase())}`;
  const result = await checkRateLimit(
    getStore(),
    `${rule}:${await clientKey()}${suffix}`,
    RATE_LIMIT_RULES[rule],
  );
  if (result.degraded) logger.warn("rate_limit.store_unavailable", { rule });
  if (!result.allowed) logger.warn("rate_limit.exceeded", { rule });
  return result;
}
