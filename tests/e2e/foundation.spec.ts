import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** Collecte les erreurs console et les requêtes réseau en échec. */
function watchPage(page: Page) {
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") problems.push(`console: ${msg.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`exception: ${error.message}`));
  page.on("requestfailed", (req) =>
    problems.push(`réseau: ${req.url()} (${req.failure()?.errorText})`),
  );
  page.on("response", (res) => {
    if (res.status() >= 400) problems.push(`HTTP ${res.status()}: ${res.url()}`);
  });
  return problems;
}

test.describe("socle technique", () => {
  test("page d'attente : chargement propre, démonstration identifiée, noindex", async ({
    page,
  }) => {
    const problems = watchPage(page);
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await expect(page.getByTestId("demo-banner")).toContainText("non officielle");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.getByRole("img", { name: "CIS-TECH" })).toBeVisible();
    expect(
      await page
        .getByRole("img", { name: "CIS-TECH" })
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    ).toBeGreaterThan(0);
    expect(problems).toEqual([]);
  });

  test("en-têtes de sécurité et d'indexation", async ({ request }) => {
    const headers = (await request.get("/")).headers();
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["content-security-policy"]).not.toContain("unsafe-eval");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-robots-tag"]).toContain("noindex");
    expect(headers["strict-transport-security"]).toContain("max-age=");
    expect(headers["x-powered-by"]).toBeUndefined();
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
  });

  test("404 générique", async ({ page }) => {
    const response = await page.goto("/page-inexistante");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  });

  test("accessibilité automatisée (axe, WCAG 2.2 AA) — page d'attente", async ({ page }) => {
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
    // Toutes les images de marque se chargent réellement.
    const images = page.locator("main img");
    expect(await images.count()).toBe(9);
    for (const img of await images.all()) {
      await img.scrollIntoViewIfNeeded();
      await expect
        .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
        .toBe(true);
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
