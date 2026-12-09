import { expect, test } from "@playwright/test";

import { E2E_CREDENTIALS } from "../../playwright.config";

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
  ]) {
    test(`refuse ${path} sans identifiants`, async () => {
      const response = await anonymous.get(path);
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toContain("Basic");
      expect(response.headers.get("x-robots-tag")).toContain("noindex");
    });
  }

  test("laisse passer uniquement les fichiers de marque statiques (non confidentiels)", async () => {
    expect((await anonymous.get("/brand/logos/logo-primary-on-light.png")).status).toBe(200);
  });

  test("refuse des identifiants erronés", async () => {
    const response = await anonymous.get("/", {
      headers: { authorization: `Basic ${Buffer.from("e2e:mauvais").toString("base64")}` },
    });
    expect(response.status).toBe(401);
  });

  test("accepte les identifiants valides", async () => {
    const token = Buffer.from(`${E2E_CREDENTIALS.username}:${E2E_CREDENTIALS.password}`).toString(
      "base64",
    );
    const response = await anonymous.get("/api/health", {
      headers: { authorization: `Basic ${token}` },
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
