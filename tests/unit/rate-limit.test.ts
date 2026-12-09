import { describe, expect, it } from "vitest";

import {
  checkRateLimit,
  MemoryRateLimitStore,
  RATE_LIMIT_RULES,
  RedisRestRateLimitStore,
} from "@/lib/security/rate-limit";

describe("limitation de débit", () => {
  const rule = { limit: 3, windowMs: 1000, onStoreError: "allow" } as const;

  it("bloque au-delà de la limite puis réinitialise après la fenêtre", async () => {
    const store = new MemoryRateLimitStore();
    const results = [];
    for (let i = 0; i < 4; i += 1) results.push(await checkRateLimit(store, "ip:1", rule, 0));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results[3]?.remaining).toBe(0);
    expect((await checkRateLimit(store, "ip:1", rule, 1000)).allowed).toBe(true);
  });

  it("isole les clés", async () => {
    const store = new MemoryRateLimitStore();
    for (let i = 0; i < 3; i += 1) await checkRateLimit(store, "a", rule, 0);
    expect((await checkRateLimit(store, "b", rule, 0)).allowed).toBe(true);
  });

  it("borne la mémoire utilisée", async () => {
    const store = new MemoryRateLimitStore(10);
    for (let i = 0; i < 50; i += 1) await checkRateLimit(store, `k${i}`, rule, 0);
    expect(
      (store as unknown as { buckets: Map<string, unknown> }).buckets.size,
    ).toBeLessThanOrEqual(10);
  });
});

describe("limitation de débit distribuée (Redis REST)", () => {
  const rule = { limit: 2, windowMs: 60_000, onStoreError: "deny" } as const;

  /** Faux serveur Redis REST : INCR atomique, PEXPIRE NX, PTTL — protocole pipeline. */
  function fakeRedis() {
    const data = new Map<string, { value: number; expiresAt: number | null }>();
    const calls: { url: string; init: RequestInit }[] = [];
    const fetch = async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const commands = JSON.parse(String(init.body)) as string[][];
      const results = commands.map(([cmd, key = "", arg]) => {
        const entry = data.get(key);
        if (cmd === "INCR") {
          const next = { value: (entry?.value ?? 0) + 1, expiresAt: entry?.expiresAt ?? null };
          data.set(key, next);
          return { result: next.value };
        }
        if (cmd === "PEXPIRE") {
          if (!entry || entry.expiresAt !== null) return { result: 0 };
          entry.expiresAt = Number(arg);
          return { result: 1 };
        }
        return { result: entry?.expiresAt ?? -1 };
      });
      return new Response(JSON.stringify(results), { status: 200 });
    };
    return { fetch, calls, data };
  }

  it("compte de façon partagée entre instances et applique la fenêtre", async () => {
    const redis = fakeRedis();
    const options = { url: "https://redis.example.test/", token: "t", prefix: "cis:rl:test" };
    const instanceA = new RedisRestRateLimitStore({ ...options, fetch: redis.fetch });
    const instanceB = new RedisRestRateLimitStore({ ...options, fetch: redis.fetch });
    const results = [
      await checkRateLimit(instanceA, "checkout:abc", rule, 0),
      await checkRateLimit(instanceB, "checkout:abc", rule, 0),
      await checkRateLimit(instanceA, "checkout:abc", rule, 0),
    ];
    expect(results.map((r) => r.allowed)).toEqual([true, true, false]);
    expect(results[0]?.resetAt).toBe(60_000);
    expect(redis.data.has("cis:rl:test:checkout:abc")).toBe(true);
    const first = redis.calls[0];
    expect(first?.url).toBe("https://redis.example.test/pipeline");
    expect(new Headers(first?.init.headers).get("authorization")).toBe("Bearer t");
  });

  it("refuse (deny) ou autorise (allow) selon la règle si le magasin est indisponible", async () => {
    const down = new RedisRestRateLimitStore({
      url: "https://redis.example.test",
      token: "t",
      prefix: "p",
      fetch: async () => new Response("indisponible", { status: 503 }),
    });
    const denied = await checkRateLimit(down, "k", rule, 0);
    expect(denied).toMatchObject({ allowed: false, degraded: true });
    const allowed = await checkRateLimit(down, "k", { ...rule, onStoreError: "allow" }, 0);
    expect(allowed).toMatchObject({ allowed: true, degraded: true });
  });

  it("rejette une réponse inattendue plutôt que d'autoriser silencieusement", async () => {
    const odd = new RedisRestRateLimitStore({
      url: "https://redis.example.test",
      token: "t",
      prefix: "p",
      fetch: async () => new Response(JSON.stringify({ error: "WRONGTYPE" }), { status: 200 }),
    });
    expect((await checkRateLimit(odd, "k", rule, 0)).allowed).toBe(false);
  });

  it("les règles d'authentification et de paiement échouent fermées", () => {
    expect(RATE_LIMIT_RULES.checkout.onStoreError).toBe("deny");
    expect(RATE_LIMIT_RULES.authentication.onStoreError).toBe("deny");
  });
});
