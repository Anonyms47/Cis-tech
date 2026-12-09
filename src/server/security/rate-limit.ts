import "server-only";

import { headers } from "next/headers";

import { isDistributedRateLimitConfigured } from "@/config/env.schema";
import { getServerEnv } from "@/config/env.server";
import { logger } from "@/lib/logger";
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

/** Magasin distribué s'il est configuré ; mémoire sinon (développement / préproduction). */
function getStore(): RateLimitStore {
  if (store) return store;
  const env = getServerEnv();
  if (isDistributedRateLimitConfigured(env)) {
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
async function clientKey(): Promise<string> {
  const h = await headers();
  const ip =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "inconnu";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
  return Array.from(new Uint8Array(digest).slice(0, 12), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

/** À appeler en tête de toute Server Action ou Route Handler sensible. */
export async function enforceRateLimit(rule: RateLimitRuleName): Promise<RateLimitResult> {
  const result = await checkRateLimit(
    getStore(),
    `${rule}:${await clientKey()}`,
    RATE_LIMIT_RULES[rule],
  );
  if (result.degraded) logger.warn("rate_limit.store_unavailable", { rule });
  if (!result.allowed) logger.warn("rate_limit.exceeded", { rule });
  return result;
}
