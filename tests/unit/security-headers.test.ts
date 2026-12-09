import { describe, expect, it } from "vitest";

import {
  buildContentSecurityPolicy,
  buildSecurityHeaders,
  createNonce,
} from "@/config/security-headers";

const header = (headers: { key: string; value: string }[], key: string) =>
  headers.find((h) => h.key === key)?.value;

describe("en-têtes de sécurité", () => {
  const nonce = createNonce();
  const scriptSrc = (csp: string) => csp.split("; ").find((d) => d.startsWith("script-src ")) ?? "";

  it("produit une CSP de production stricte sur les directives critiques", () => {
    const csp = buildContentSecurityPolicy({ isDev: false, nonce });
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("n'autorise aucun script inline sans le nonce de la requête", () => {
    const scripts = scriptSrc(buildContentSecurityPolicy({ isDev: false, nonce }));
    expect(scripts).toContain(`'nonce-${nonce}'`);
    expect(scripts).toContain("'strict-dynamic'");
    expect(scripts).not.toContain("'unsafe-inline'");
  });

  it("génère des nonces de 128 bits, uniques", () => {
    const nonces = new Set(Array.from({ length: 1000 }, () => createNonce()));
    expect(nonces.size).toBe(1000);
    for (const value of nonces) expect(value).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });

  it("refuse un nonce malformé (injection de directive)", () => {
    expect(() =>
      buildContentSecurityPolicy({ isDev: false, nonce: "abc'; script-src * 'unsafe-inline" }),
    ).toThrow(/Nonce/);
  });

  it("n'autorise 'unsafe-eval' qu'en développement", () => {
    expect(scriptSrc(buildContentSecurityPolicy({ isDev: true, nonce }))).toContain(
      "'unsafe-eval'",
    );
  });

  it("autorise uniquement l'origine Supabase configurée", () => {
    const csp = buildContentSecurityPolicy({
      isDev: false,
      nonce,
      supabaseUrl: "https://abc.supabase.co/some/path",
    });
    expect(csp).toContain("connect-src 'self' https://abc.supabase.co wss://abc.supabase.co");
    expect(csp).toContain("img-src 'self' data: blob: https://abc.supabase.co");
  });

  it("ne sert pas de CSP statique concurrente (posée par le proxy avec nonce)", () => {
    expect(
      header(
        buildSecurityHeaders({ isDev: false, allowIndexing: false }),
        "Content-Security-Policy",
      ),
    ).toBeUndefined();
  });

  it("ajoute X-Robots-Tag noindex quand l'indexation est interdite", () => {
    expect(
      header(buildSecurityHeaders({ isDev: false, allowIndexing: false }), "X-Robots-Tag"),
    ).toMatch(/noindex/);
    expect(
      header(buildSecurityHeaders({ isDev: false, allowIndexing: true }), "X-Robots-Tag"),
    ).toBeUndefined();
  });

  it("active HSTS en production uniquement et protège contre le clickjacking", () => {
    const prod = buildSecurityHeaders({ isDev: false, allowIndexing: false });
    expect(header(prod, "Strict-Transport-Security")).toMatch(/max-age=63072000/);
    expect(header(prod, "X-Frame-Options")).toBe("DENY");
    expect(header(prod, "X-Content-Type-Options")).toBe("nosniff");
    expect(
      header(
        buildSecurityHeaders({ isDev: true, allowIndexing: false }),
        "Strict-Transport-Security",
      ),
    ).toBeUndefined();
  });
});
