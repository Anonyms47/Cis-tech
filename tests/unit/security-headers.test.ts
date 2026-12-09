import { describe, expect, it } from "vitest";

import { buildContentSecurityPolicy, buildSecurityHeaders } from "@/config/security-headers";

const header = (headers: { key: string; value: string }[], key: string) =>
  headers.find((h) => h.key === key)?.value;

describe("en-têtes de sécurité", () => {
  it("produit une CSP de production stricte sur les directives critiques", () => {
    const csp = buildContentSecurityPolicy({ isDev: false, allowIndexing: false });
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("n'autorise 'unsafe-eval' qu'en développement", () => {
    expect(buildContentSecurityPolicy({ isDev: true, allowIndexing: false })).toContain(
      "'unsafe-eval'",
    );
  });

  it("autorise uniquement l'origine Supabase configurée", () => {
    const csp = buildContentSecurityPolicy({
      isDev: false,
      allowIndexing: false,
      supabaseUrl: "https://abc.supabase.co/some/path",
    });
    expect(csp).toContain("connect-src 'self' https://abc.supabase.co wss://abc.supabase.co");
    expect(csp).toContain("img-src 'self' data: blob: https://abc.supabase.co");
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
