import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * Parcours d'achat de démonstration : tout est enregistré comme fictif, rien n'est
 * transmis (aucun numéro de CIS-TECH, aucun paiement réel).
 */

async function openFirstProduct(page: Page, universe: string) {
  await page.goto(`/boutique?univers=${universe}`);
  const link = page.locator("main a[href^='/produits/']").first();
  const href = await link.getAttribute("href");
  if (!href) throw new Error("aucun produit");
  await page.goto(href);
  return href;
}

async function expectNoA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    results.violations.flatMap((v) =>
      v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} — ${n.failureSummary ?? ""}`),
    ),
  ).toEqual([]);
}

test.describe("commerce (démonstration)", () => {
  test("panier → commande invitée en 3 étapes → confirmation → suivi", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await openFirstProduct(page, "audio");
    await page.getByTestId("add-to-cart").click();
    await openFirstProduct(page, "energie");
    await page.getByTestId("add-to-cart").click();

    await page.goto("/panier");
    await expect(page.getByTestId("cart-lines").locator("li")).toHaveCount(2);
    await expect(page.getByTestId("go-checkout")).toBeVisible();
    await expectNoA11yViolations(page);
    await page.getByTestId("go-checkout").click();

    await expect(page).toHaveURL(/\/commande$/);
    // Étape 1 vide : erreurs annoncées, pas de passage à l'étape suivante.
    await page.getByTestId("next-step").click();
    await expect(page.getByText("Indique ton nom (2 caractères minimum).")).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByTestId("fill-demo").click();
    await page.getByTestId("next-step").click();
    await expect(page.getByRole("heading", { name: "Livraison", level: 2 })).toBeFocused();
    await page.getByTestId("next-step").click();
    await expect(page.getByRole("heading", { name: "Récapitulatif", level: 2 })).toBeVisible();
    await expectNoA11yViolations(page);
    await page.getByTestId("confirm-order").click();

    await expect(page).toHaveURL(/\/confirmation\?commande=CT-\d{4}-\d{6}&jeton=/);
    await expect(page.getByTestId("order-number")).toHaveText(/^CT-\d{4}-\d{6}$/);
    await expect(page.getByText("Commande fictive").first()).toBeVisible();
    // Démonstration : aucun lien WhatsApp vers un numéro réel.
    await expect(page.getByTestId("whatsapp-disabled")).toBeVisible();
    await expect(page.locator("a[href*='wa.me']")).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("cis.cart.v1"))).toBe("[]");
    await expectNoA11yViolations(page);

    await page.getByRole("link", { name: "Ouvrir le suivi" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Commande CT-/);
    expect(errors).toEqual([]);
  });

  test("acheter maintenant ne touche pas au panier existant", async ({ page }) => {
    await openFirstProduct(page, "audio");
    await page.getByTestId("add-to-cart").click();
    const before = await page.evaluate(() => localStorage.getItem("cis.cart.v1"));

    await openFirstProduct(page, "energie");
    await page.getByRole("button", { name: "Acheter maintenant" }).click();
    await expect(page).toHaveURL(/\/commande\?direct=/);
    await expect(page.getByText("Achat immédiat · ton panier reste intact")).toBeVisible();
    await expect(page.getByTestId("checkout-lines").first().locator("li")).toHaveCount(1);
    expect(await page.evaluate(() => localStorage.getItem("cis.cart.v1"))).toBe(before);
  });

  test("le suivi exige la référence ET le jeton", async ({ page }) => {
    await page.goto("/suivi?commande=CT-2026-000001&jeton=" + "A".repeat(43));
    await expect(
      page.getByText("Aucune commande ne correspond à cette référence et à ce code."),
    ).toBeVisible();
    await page.goto("/confirmation?commande=CT-2026-000001");
    await expect(page.getByRole("heading", { name: "Lien de commande invalide" })).toBeVisible();
  });

  test("un panier local altéré n'impose aucun prix", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() =>
      localStorage.setItem(
        "cis.cart.v1",
        JSON.stringify([
          { variantId: "00000000-0000-4000-8000-000000000000", quantity: 1, price: 1 },
        ]),
      ),
    );
    await page.goto("/panier");
    await expect(
      page.getByText("Un article n'est plus au catalogue et a été retiré."),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ton panier est vide" })).toBeVisible();
  });
});

test.describe("parcours de découverte", () => {
  test("Finder : questions puis 3 recommandations expliquées, dans le budget", async ({ page }) => {
    await page.goto("/finder");
    await page.getByRole("link", { name: /^Écouter/ }).click();
    await expect(
      page.getByRole("heading", { name: "Quel est ton budget maximum ?" }),
    ).toBeVisible();
    await page.getByRole("link", { name: /^Peu importe/ }).click();
    await page.getByRole("link", { name: /^Le petit prix/ }).click();
    const picks = page.getByTestId("finder-picks").locator(":scope > li");
    await expect(picks).toHaveCount(3);
    await expect(picks.first()).toContainText("Pourquoi ce choix");
    await expectNoA11yViolations(page);
  });

  test("Finder : protéger ses AirPods demande l'appareil et cite la déclaration du vendeur", async ({
    page,
  }) => {
    await page.goto("/finder?besoin=coques");
    await page.getByRole("link", { name: /^AirPods Pro 2/ }).click();
    await page.getByRole("link", { name: /^Peu importe/ }).click();
    await page.getByRole("link", { name: /^Le petit prix/ }).click();
    await expect(page.getByTestId("finder-picks")).toContainText("déclaration du vendeur");
  });

  test("collections, favoris et à propos répondent sans erreur", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/collections");
    await page.getByTestId("collections-grid").getByRole("link").first().click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Ajout d'un favori depuis la collection, retrouvé dans /favoris.
    const productLink = page.locator("main a[href^='/produits/']").first();
    const name = (await productLink.textContent())?.trim() ?? "";
    await page
      .getByRole("button", { name: /favoris/i })
      .first()
      .click();
    await page.goto("/favoris");
    await expect(page.getByTestId("favorites-grid")).toContainText(name.slice(0, 12));
    await expectNoA11yViolations(page);
    await page.goto("/a-propos");
    await expect(page.getByText("annonce non vérifiée").first()).toBeVisible();
    await expectNoA11yViolations(page);
    expect(errors).toEqual([]);
  });
});
