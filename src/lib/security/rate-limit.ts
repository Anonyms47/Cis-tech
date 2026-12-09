/**
 * Limitation de débit à fenêtre fixe.
 *
 * ⚠️ L'implémentation en mémoire ne convient qu'au développement et aux tests :
 * en environnement serverless, chaque instance a sa propre mémoire. En production,
 * fournir un `RateLimitStore` partagé (décision ouverte D-012 : base Supabase,
 * Redis managé ou pare-feu de l'hébergeur).
 */
export interface RateLimitRule {
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

export interface RateLimitStore {
  increment(
    key: string,
    windowMs: number,
    now: number,
  ): Promise<{ count: number; resetAt: number }>;
}

export class MemoryRateLimitStore implements RateLimitStore {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();
  constructor(private readonly maxKeys = 10_000) {}

  async increment(key: string, windowMs: number, now: number) {
    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      if (this.buckets.size >= this.maxKeys) this.evictExpired(now);
      const bucket = { count: 1, resetAt: now + windowMs };
      this.buckets.set(key, bucket);
      return bucket;
    }
    existing.count += 1;
    return existing;
  }

  private evictExpired(now: number) {
    for (const [key, bucket] of this.buckets) if (bucket.resetAt <= now) this.buckets.delete(key);
    // Protection mémoire : si toujours plein, on retire la plus ancienne entrée.
    if (this.buckets.size >= this.maxKeys) {
      const oldest = this.buckets.keys().next().value;
      if (oldest !== undefined) this.buckets.delete(oldest);
    }
  }
}

export async function checkRateLimit(
  store: RateLimitStore,
  key: string,
  rule: RateLimitRule,
  now: number = Date.now(),
): Promise<RateLimitResult> {
  const { count, resetAt } = await store.increment(key, rule.windowMs, now);
  return { allowed: count <= rule.limit, remaining: Math.max(0, rule.limit - count), resetAt };
}

/** Règles prévues pour les futurs endpoints sensibles (valeurs provisoires). */
export const RATE_LIMIT_RULES = {
  checkout: { limit: 5, windowMs: 60_000 },
  authentication: { limit: 10, windowMs: 15 * 60_000 },
  contact: { limit: 3, windowMs: 10 * 60_000 },
} as const satisfies Record<string, RateLimitRule>;
