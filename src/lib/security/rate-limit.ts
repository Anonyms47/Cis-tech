/**
 * Limitation de débit à fenêtre fixe (décision D-012).
 *
 * Deux magasins interchangeables :
 *  - `MemoryRateLimitStore` : développement et tests UNIQUEMENT (en serverless, chaque
 *    instance a sa propre mémoire : la limite serait contournable) ;
 *  - `RedisRestRateLimitStore` : magasin DISTRIBUÉ via l'API REST « Redis over HTTP »
 *    (protocole Upstash, également servi par des passerelles auto-hébergées comme
 *    serverless-redis-http). Fonctionne en Edge et en serverless, sans dépendance npm.
 *
 * Le choix du fournisseur (et toute dépense) reste soumis à autorisation : voir docs/SECURITY.md.
 */
export interface RateLimitRule {
  limit: number;
  windowMs: number;
  /**
   * Comportement si le magasin est indisponible : "deny" protège les endpoints coûteux ou
   * abusables (paiement, authentification) ; "allow" privilégie la disponibilité.
   */
  onStoreError: "allow" | "deny";
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  /** Vrai si la décision a été prise sans pouvoir joindre le magasin. */
  degraded: boolean;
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

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface RedisRestOptions {
  url: string;
  token: string;
  /** Préfixe des clés (isole les environnements partageant une base). */
  prefix: string;
  timeoutMs?: number;
  fetch?: FetchLike;
}

/**
 * Magasin distribué. Une seule requête HTTP (pipeline) par appel :
 *   INCR clé · PEXPIRE clé fenêtre NX · PTTL clé
 * INCR est atomique côté Redis : aucune course entre instances.
 */
export class RedisRestRateLimitStore implements RateLimitStore {
  private readonly fetcher: FetchLike;
  constructor(private readonly options: RedisRestOptions) {
    this.fetcher = options.fetch ?? ((input, init) => fetch(input, init));
  }

  async increment(key: string, windowMs: number, now: number) {
    const fullKey = `${this.options.prefix}:${key}`;
    const response = await this.fetcher(`${this.options.url.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.options.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", fullKey],
        ["PEXPIRE", fullKey, String(windowMs), "NX"],
        ["PTTL", fullKey],
      ]),
      cache: "no-store",
      signal: AbortSignal.timeout(this.options.timeoutMs ?? 1500),
    });
    if (!response.ok)
      throw new Error(`Magasin de limitation indisponible (HTTP ${response.status}).`);
    const payload: unknown = await response.json();
    const results = Array.isArray(payload)
      ? payload.map((entry: unknown) =>
          entry && typeof entry === "object" && "result" in entry ? entry.result : undefined,
        )
      : [];
    const count = Number(results[0]);
    const ttl = Number(results[2]);
    if (!Number.isInteger(count) || count < 1) throw new Error("Réponse Redis inattendue.");
    return { count, resetAt: now + (Number.isFinite(ttl) && ttl > 0 ? ttl : windowMs) };
  }
}

export async function checkRateLimit(
  store: RateLimitStore,
  key: string,
  rule: RateLimitRule,
  now: number = Date.now(),
): Promise<RateLimitResult> {
  try {
    const { count, resetAt } = await store.increment(key, rule.windowMs, now);
    return {
      allowed: count <= rule.limit,
      remaining: Math.max(0, rule.limit - count),
      resetAt,
      degraded: false,
    };
  } catch {
    return {
      allowed: rule.onStoreError === "allow",
      remaining: 0,
      resetAt: now + rule.windowMs,
      degraded: true,
    };
  }
}

/** Règles des endpoints sensibles (valeurs provisoires, à ajuster sur trafic réel). */
export const RATE_LIMIT_RULES = {
  checkout: { limit: 5, windowMs: 60_000, onStoreError: "deny" },
  authentication: { limit: 10, windowMs: 15 * 60_000, onStoreError: "deny" },
  contact: { limit: 3, windowMs: 10 * 60_000, onStoreError: "allow" },
  search: { limit: 60, windowMs: 60_000, onStoreError: "allow" },
  cartQuote: { limit: 60, windowMs: 60_000, onStoreError: "allow" },
  orderTracking: { limit: 10, windowMs: 10 * 60_000, onStoreError: "deny" },
  /** Par adresse ET par compte visé (D-035) : bloque le bourrage d'identifiants sur un compte. */
  staffLogin: { limit: 5, windowMs: 15 * 60_000, onStoreError: "deny" },
  /** Par adresse, tous comptes confondus : bloque le balayage de comptes depuis une même origine. */
  staffLoginIp: { limit: 20, windowMs: 15 * 60_000, onStoreError: "deny" },
  /** Double authentification : 6 chiffres, donc peu d'essais par fenêtre (D-058). */
  staffMfa: { limit: 8, windowMs: 15 * 60_000, onStoreError: "deny" },
  /** Actions de la console d'équipe (transitions, ajustements) : anti-rafale. */
  staffAction: { limit: 60, windowMs: 60_000, onStoreError: "allow" },
  /** Recherche globale de la console (Ctrl/Cmd+K) : frappe débouncée, plafond large. */
  staffSearch: { limit: 120, windowMs: 60_000, onStoreError: "allow" },
  /** Rendu PDF des documents de commande (coût CPU) : par agent et par adresse. */
  documentRender: { limit: 30, windowMs: 60_000, onStoreError: "allow" },
  /** Export CSV du catalogue (requête complète) : par agent et par adresse. */
  catalogExport: { limit: 10, windowMs: 60_000, onStoreError: "allow" },
  /** Envoi de photos (décodage et réencodage, coût CPU et mémoire) : refus si le store tombe. */
  staffUpload: { limit: 20, windowMs: 10 * 60_000, onStoreError: "deny" },
  labTool: { limit: 20, windowMs: 60_000, onStoreError: "allow" },
} as const satisfies Record<string, RateLimitRule>;

export type RateLimitRuleName = keyof typeof RATE_LIMIT_RULES;
