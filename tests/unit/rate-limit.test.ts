import { describe, expect, it } from "vitest";

import { checkRateLimit, MemoryRateLimitStore } from "@/lib/security/rate-limit";

describe("limitation de débit", () => {
  const rule = { limit: 3, windowMs: 1000 };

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
