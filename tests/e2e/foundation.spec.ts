import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** Collecte les erreurs console et les requêtes réseau en échec. */
function watchPage(page: Page) {
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") problems.push(`console: ${msg.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`exception: ${error.message}`));
  page.on("requestfailed", (req) => {
    // Préchargement de page (RSC) annulé par le routeur Next.js lui-même quand la navigation
    // change ou que la page se ferme : comportement normal, pas une erreur réseau.
    const cancelled = /ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(
      req.failure()?.errorText ?? "",
    );
    if (cancelled && new URL(req.url()).searchParams.has("_rsc")) return;
    problems.push(`réseau: ${req.url()} (${req.failure()?.errorText})`);
  });
  // Défi Basic Auth de la préproduction : Firefox et WebKit n'envoient les identifiants
  // qu'après un 401 portant `WWW-Authenticate`, puis rejouent la requête. Ce 401 n'est retiré
  // que si la même URL est ensuite servie avec succès ; un vrai refus reste signalé.
  const challenged = new Map<string, string>();
  page.on("response", (res) => {
    const url = res.url();
    if (res.status() === 401 && res.headers()["www-authenticate"]?.startsWith("Basic")) {
      const entry = `HTTP 401: ${url}`;
      challenged.set(url, entry);
      problems.push(entry);
      return;
    }
    if (res.status() < 400 && challenged.has(url)) {
      problems.splice(problems.indexOf(challenged.get(url) ?? ""), 1);
      challenged.delete(url);
      return;
    }
    if (res.status() >= 400) problems.push(`HTTP ${res.status()}: ${url}`);
  });
  return problems;
}

test.describe("socle technique", () => {
  test("accueil : chargement propre, démonstration identifiée, noindex", async ({ page }) => {
    const problems = watchPage(page);
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await expect(page.getByTestId("demo-banner")).toContainText("non officielle");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    // Signature complète (avec slogan) dans le pied de page, à sa hauteur de référence.
    const logo = page
      .getByRole("contentinfo")
      .getByRole("img", { name: /^CIS-TECH — La Technologie à portée de main$/ });
    await logo.scrollIntoViewIfNeeded();
    await expect(logo).toBeVisible();
    expect((await logo.boundingBox())?.height).toBe(128);
    expect(problems).toEqual([]);
  });

  test("en-têtes de sécurité et d'indexation", async ({ request }) => {
    const headers = (await request.get("/")).headers();
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["content-security-policy"]).not.toContain("unsafe-eval");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-robots-tag"]).toContain("noindex");
    // Recette servie en http://localhost : HSTS et upgrade-insecure-requests seraient faux ici
    // (WebKit forcerait HTTPS). En HTTPS, leur présence est vérifiée par les tests unitaires
    // et HTTPS est imposé hors localhost par le schéma d'environnement.
    expect(headers["strict-transport-security"]).toBeUndefined();
    expect(headers["content-security-policy"]).not.toContain("upgrade-insecure-requests");
    expect(headers["x-powered-by"]).toBeUndefined();
  });

  test("CSP à nonce : unique par requête, appliqué à tous les scripts, sans 'unsafe-inline'", async ({
    request,
  }) => {
    const responses = await Promise.all([request.get("/"), request.get("/")]);
    const nonces = [];
    for (const response of responses) {
      const csp = response.headers()["content-security-policy"] ?? "";
      const scriptSrc = csp.split("; ").find((d) => d.startsWith("script-src ")) ?? "";
      expect(scriptSrc).not.toContain("'unsafe-inline'");
      expect(scriptSrc).toContain("'strict-dynamic'");
      const nonce = /'nonce-([^']+)'/.exec(scriptSrc)?.[1];
      expect(nonce).toBeDefined();
      nonces.push(nonce);
      const html = await response.text();
      const scripts = html.match(/<script\b[^>]*>/g) ?? [];
      expect(scripts.length).toBeGreaterThan(0);
      for (const tag of scripts) expect(tag).toContain(`nonce="${nonce}"`);
    }
    expect(nonces[0]).not.toBe(nonces[1]);
  });

  test("robots.txt interdit toute indexation", async ({ request }) => {
    const body = await (await request.get("/robots.txt")).text();
    expect(body).toMatch(/User-Agent: \*\s+Disallow: \//i);
    expect(body).not.toMatch(/Sitemap/i);
  });

  test("manifeste et icônes servis", async ({ request }) => {
    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(manifest.icons.map((i: { purpose: string }) => i.purpose)).toContain("maskable");
    for (const icon of [
      ...manifest.icons.map((i: { src: string }) => i.src),
      "/brand/favicons/favicon.ico",
    ]) {
      const response = await request.get(icon);
      expect(response.status(), icon).toBe(200);
    }
    // Préproduction protégée : manifeste servi (avec identifiants) mais non déclaré (D-045).
    const html = await (await request.get("/")).text();
    expect(html).not.toMatch(/rel="manifest"/);
  });

  test("404 générique", async ({ page }) => {
    const response = await page.goto("/page-inexistante");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  });

  test("accessibilité automatisée (axe, WCAG 2.2 AA) — accueil", async ({ page }) => {
    await page.goto("/");
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});

test.describe("laboratoire technique", () => {
  test("rendu complet sans erreur", async ({ page }) => {
    const problems = watchPage(page);
    await page.goto("/lab");
    await expect(
      page.getByRole("heading", { level: 1, name: "Laboratoire technique" }),
    ).toBeVisible();
    await expect(page.getByTestId("env-status")).toContainText("preview");
    await expect(page.getByTestId("env-status")).toContainText("bloquées (serveur)");
    // Marques vectorielles inline : la couleur suit la surface (Obsidian / blanc).
    const fill = (testId: string) =>
      page
        .getByTestId(testId)
        .locator("svg[data-logo-mark]")
        .first()
        .evaluate((el) => getComputedStyle(el).color);
    expect(await fill("brand-light")).toBe("rgb(8, 9, 11)");
    expect(await fill("brand-dark")).toBe("rgb(255, 255, 255)");
    await expect(
      page.getByTestId("brand-light").locator('[data-logo-mark="microMark"]'),
    ).toHaveCount(2);
    for (const svg of await page.locator("main svg[data-logo-mark]").all()) {
      expect((await svg.boundingBox())?.width ?? 0).toBeGreaterThan(0);
    }
    expect(problems).toEqual([]);
  });

  test("validation serveur du téléphone sénégalais", async ({ page }) => {
    await page.goto("/lab");
    const field = page.getByLabel("Numéro de téléphone");
    await field.fill("77 123 45 67");
    await page.getByRole("button", { name: "Vérifier" }).click();
    await expect(page.getByTestId("phone-result")).toContainText("+221771234567");
    await field.fill("12345");
    await page.getByRole("button", { name: "Vérifier" }).click();
    // (L'annonceur de route de Next.js porte aussi role="alert" : on cible le contenu principal.)
    await expect(page.locator("main").getByRole("alert")).toHaveText("Numéro sénégalais invalide.");
    await expect(field).toHaveAttribute("aria-invalid", "true");
  });

  test("limitation de débit appliquée côté serveur à l'action du laboratoire", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "Un seul navigateur suffit.");
    // Compartiment dédié (le magasin en mémoire est partagé par tous les tests).
    await page.setExtraHTTPHeaders({ "x-forwarded-for": `198.51.100.${Date.now() % 250}` });
    await page.goto("/lab");
    const field = page.getByLabel("Numéro de téléphone");
    const button = page.getByRole("button", { name: "Vérifier" });
    // 20 requêtes autorisées par minute : on alterne deux numéros pour observer chaque réponse.
    for (let i = 0; i < 20; i += 1) {
      const prefix = i % 2 === 0 ? "77" : "78";
      await field.fill(`${prefix} 123 45 67`);
      await button.click();
      await expect(page.getByTestId("phone-result")).toContainText(`+221${prefix}1234567`);
    }
    await field.fill("76 123 45 67");
    await button.click();
    await expect(page.locator("main").getByRole("alert")).toHaveText(/Trop de requêtes/);
  });

  test("respect de la réduction des animations", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/lab");
    await expect(page.getByTestId("reduced-motion-state")).toContainText("activée");
  });

  test("navigation clavier : lien d'évitement en premier", async ({ page, isMobile }) => {
    test.skip(isMobile, "Pas de clavier physique sur mobile.");
    await page.goto("/lab");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Aller au contenu principal" });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#contenu")).toBeFocused();
  });

  test("responsive : pas de défilement horizontal, point de rupture cohérent", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/lab");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(page.getByTestId("breakpoint")).toContainText(isMobile ? "base" : "xl");
  });

  test("accessibilité automatisée (axe) — laboratoire", async ({ page }) => {
    await page.goto("/lab");
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
  });
});
