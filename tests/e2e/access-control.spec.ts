import { expect, test } from "@playwright/test";

import { E2E_CREDENTIALS } from "../../playwright.config";

function validAuthorization(): string {
  const { username, password } = E2E_CREDENTIALS;
  return `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
}

/** La préproduction doit être réellement protégée (robots/noindex ne suffisent pas). */
test.describe("restriction d'accès de la préproduction", () => {
  // `fetch` natif : aucune option Playwright (les contextes Playwright hériteraient des
  // identifiants de la configuration et les renverraient après le défi 401).
  let baseUrl = "";
  test.beforeEach(({ baseURL }) => {
    baseUrl = baseURL ?? "";
  });
  const anonymous = {
    get: (path: string, init?: RequestInit) => fetch(new URL(path, baseUrl), init),
  };

  for (const path of [
    "/",
    "/lab",
    "/api/health",
    "/robots.txt",
    "/manifest.webmanifest",
    "/page-inconnue",
    // Phase 0.1 : plus aucune exception (fichiers de marque, optimiseur d'images).
    "/brand/marks/full-signature-obsidian.svg",
    "/brand/logos/logo-primary-on-light.png",
    "/brand/favicons/favicon.ico",
    "/_next/image?url=%2Fimages%2Fproduit.png&w=64&q=75",
    // D-032 : seules les photos du catalogue au nom haché exact sont publiques.
    "/images/catalog/",
    "/images/catalog/ABCDEF0123456789.png",
    "/images/catalog/0123456789abcdef.svg",
    "/images/catalog/../../brand/favicons/favicon.ico",
    "/images/autre/0123456789abcdef.png",
  ]) {
    test(`refuse ${path} sans identifiants`, async () => {
      const response = await anonymous.get(path);
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toContain("Basic");
      expect(response.headers.get("x-robots-tag")).toContain("noindex");
    });
  }

  test("protège aussi les ressources de build (JavaScript contenant les textes)", async () => {
    const page = await anonymous.get("/", { headers: { authorization: validAuthorization() } });
    const chunk = /\/_next\/static\/[^"]+\.js/.exec(await page.text())?.[0];
    expect(chunk).toBeDefined();
    expect((await anonymous.get(chunk ?? "")).status).toBe(401);
    const authorized = await anonymous.get(chunk ?? "", {
      headers: { authorization: validAuthorization() },
    });
    expect(authorized.status).toBe(200);
  });

  test("D-032 : une photo publique du catalogue est servie sans identifiants", async () => {
    const response = await anonymous.get("/images/catalog/015d0c3902867ebc.png");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^image\//);
    // L'optimiseur, lui, reste protégé pour un appelant externe.
    const optimized = await anonymous.get(
      "/_next/image?url=%2Fimages%2Fcatalog%2F015d0c3902867ebc.png&w=64&q=75",
    );
    expect(optimized.status).toBe(401);
  });

  test("refuse des identifiants erronés", async () => {
    const response = await anonymous.get("/", {
      headers: { authorization: `Basic ${Buffer.from("e2e:mauvais").toString("base64")}` },
    });
    expect(response.status).toBe(401);
  });

  test("accepte les identifiants valides", async () => {
    const response = await anonymous.get("/api/health", {
      headers: { authorization: validAuthorization() },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "ok",
      environment: "preview",
      demoMode: true,
      indexingAllowed: false,
      supabaseConfigured: false,
    });
  });
});
