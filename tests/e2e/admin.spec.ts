import { randomUUID } from "node:crypto";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

import { collectPageErrors } from "./support/page-errors";

import { localEnv } from "./support/local-env";
import {
  createDemoOrder,
  loginAs,
  pickInStockSku,
  pickIsolatedSku,
  waitForConsole,
  withFreshAddress,
} from "./support/staff";

/**
 * Console d'équipe (CIS Control) en démonstration : comptes FICTIFS, commandes fictives.
 * Les garde-fous testés ici sont ceux du serveur (session signée, permissions relues en
 * base, verrou de version), pas seulement l'affichage.
 */

/**
 * Attend qu'aucune animation ou transition finie ne soit en cours, en laissant d'abord passer deux
 * images : une transition peut démarrer juste APRÈS le rendu observé par le test (bouton
 * réactivé au rendu suivant). `allSettled` : une transition interrompue n'est pas une erreur.
 */
async function waitForStableRendering(page: Page) {
  await page.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    for (let round = 0; round < 20; round += 1) {
      await frame();
      await frame();
      // Les animations infinies (indicateur de chargement) ne se terminent jamais : ignorées.
      const running = document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity);
      if (running.length === 0) return;
      await Promise.allSettled(running.map((animation) => animation.finished));
    }
  });
}

async function expectNoA11yViolations(page: Page) {
  // Mesurer l'état stable, pas une transition de couleur en cours (WebKit, CI).
  await waitForStableRendering(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    results.violations.flatMap((v) =>
      v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} — ${n.failureSummary ?? ""}`),
    ),
  ).toEqual([]);
}

test.describe("console d'équipe — accès", () => {
  test("sans session : redirection vers la connexion, retour au chemin demandé, noindex", async ({
    page,
  }) => {
    await page.goto("/admin/commandes?file=a-confirmer");
    await expect(page).toHaveURL(
      /\/admin\/connexion\?suite=%2Fadmin%2Fcommandes%3Ffile%3Da-confirmer$/,
    );
    const response = await page.request.get("/admin/connexion");
    expect(response.headers()["x-robots-tag"]).toContain("noindex");
    expect(response.headers()["cache-control"]).toContain("no-store");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expectNoA11yViolations(page);
  });

  test("mot de passe faux et compte hors domaine fictif : même message générique", async ({
    page,
  }) => {
    await withFreshAddress(page);
    await page.goto("/admin/connexion");
    const email = page.getByLabel("Adresse e-mail professionnelle");
    const password = page.getByLabel("Mot de passe");

    await email.fill("gestion@demo.cis-tech.invalid");
    await password.fill("mauvais-mot-de-passe");
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page.locator("#login-error")).toHaveText("Adresse ou mot de passe incorrect.");

    // Le bon mot de passe n'ouvre JAMAIS un compte hors du domaine de démonstration.
    await email.fill("gestion@exemple.com");
    await password.fill(localEnv("DEMO_STAFF_PASSWORD"));
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page.locator("#login-error")).toHaveText("Adresse ou mot de passe incorrect.");
    await expect(page).toHaveURL(/\/admin\/connexion/);
  });

  test("redirection ouverte refusée après connexion", async ({ page }) => {
    await withFreshAddress(page);
    await page.goto("/admin/connexion?suite=%2F%2Fexemple.com%2Fadmin");
    await page.getByLabel("Adresse e-mail professionnelle").fill("gestion@demo.cis-tech.invalid");
    await page.getByLabel("Mot de passe").fill(localEnv("DEMO_STAFF_PASSWORD"));
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page).toHaveURL(/localhost:\d+\/admin$/);
  });

  test("bourrage d'identifiants : 6e tentative sur un compte bloquée", async ({ page }) => {
    await withFreshAddress(page);
    await page.goto("/admin/connexion");
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      await page
        .getByLabel("Adresse e-mail professionnelle")
        .fill("direction@demo.cis-tech.invalid");
      await page.getByLabel("Mot de passe").fill(`essai-${attempt}`);
      // Le message est identique d'un essai à l'autre : attendre la réponse du serveur à CET
      // essai, sinon le message précédent validerait l'assertion avant que l'essai soit compté.
      const answered = page.waitForResponse(
        (response) =>
          response.request().method() === "POST" &&
          response.request().headers()["next-action"] !== undefined,
      );
      await page.getByRole("button", { name: "Se connecter" }).click();
      await answered;
      await expect(page.locator("#login-error")).toHaveText(
        attempt <= 5 ? "Adresse ou mot de passe incorrect." : /Trop de tentatives/,
      );
    }
  });

  test("session falsifiée refusée ; déconnexion effective", async ({ page, context }) => {
    await context.addCookies([
      { name: "cis_staff_session", value: "eyJ2IjoxfQ.faux", url: "http://localhost:3100" },
    ]);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/connexion$/);

    await loginAs(page, "gestion");
    // Mobile : le compte est replié dans l'en-tête.
    if (test.info().project.name.startsWith("mobile")) await page.locator("header summary").click();
    await page.getByRole("button", { name: "Se déconnecter" }).filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/admin\/connexion$/);
    await page.goto("/admin/stock");
    await expect(page).toHaveURL(/\/admin\/connexion\?suite=%2Fadmin%2Fstock$/);
  });
});

test.describe("console d'équipe — rôles", () => {
  test("service client : consultation seule, stock masqué et refusé", async ({ page }) => {
    const order = await createDemoOrder();
    await loginAs(page, "service-client", `/admin/commandes/${order.number}`);
    await expect(page.getByText("Consultation seule")).toBeVisible();
    await expect(page.getByRole("button", { name: "Confirmer la commande" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Stock" })).toHaveCount(0);
    await page.goto("/admin/stock");
    await expect(page.getByRole("heading", { name: "Accès non autorisé" })).toBeVisible();
  });

  test("catalogue : aucune commande visible", async ({ page }) => {
    await loginAs(page, "catalogue", "/admin/commandes");
    await expect(page.getByRole("heading", { name: "Accès non autorisé" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Commandes" })).toHaveCount(0);
  });
});

test.describe("console d'équipe — traitement", () => {
  test("une demande est confirmée, préparée puis remise au livreur ; historique tracé", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    const order = await createDemoOrder();
    await loginAs(page, "commandes", `/admin/commandes/${order.number}`);
    await expect(page.getByRole("heading", { name: order.number })).toBeVisible();
    // Paiement à la livraison : aucun encaissement proposé sur une simple demande.
    await expect(page.getByRole("button", { name: /encaissement/i })).toHaveCount(0);
    await expectNoA11yViolations(page);

    await page.getByRole("button", { name: "Confirmer la commande" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Confirmer la commande : fait." }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Commencer la préparation" }).click();
    await page.getByRole("button", { name: "Marquer prête" }).click();

    await page.getByRole("button", { name: "Remettre au livreur" }).click();
    const dialog = page.getByRole("dialog", { name: "Remettre au livreur ?" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Confirmer" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("button", { name: "Confirmer la livraison" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Enregistrer l'encaissement total" }),
    ).toBeVisible();

    await page
      .getByLabel("Note interne (invisible pour le client)")
      .fill("[DÉMO] Livreur parti à 15 h");
    await page.getByRole("button", { name: "Ajouter la note" }).click();
    const history = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Historique" }) });
    await expect(history.getByText("[DÉMO] Livreur parti à 15 h")).toBeVisible();
    await expect(history.getByText("Commande : confirmée")).toBeVisible();
    await expect(history.getByText("Logistique : en livraison")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("annulation : motif obligatoire, stock libéré", async ({ page }) => {
    const order = await createDemoOrder();
    await loginAs(page, "commandes", `/admin/commandes/${order.number}`);
    await page.getByRole("button", { name: "Annuler la commande" }).click();
    const dialog = page.getByRole("dialog", { name: "Annuler la commande ?" });
    await dialog.getByRole("button", { name: "Confirmer" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Indiquez le motif");
    await dialog.getByLabel("Motif (obligatoire)").fill("[DÉMO] Doublon signalé par le client");
    await dialog.getByRole("button", { name: "Confirmer" }).click();
    await expect(page.getByText("Annulée", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Motif : [DÉMO] Doublon signalé par le client")).toBeVisible();
    await expect(
      page.getByText("Aucune action disponible pour votre rôle à cette étape."),
    ).toBeVisible();
  });

  test("deux onglets sur la même commande : le second est averti, rien n'est écrasé", async ({
    page: first,
    context,
  }) => {
    const order = await createDemoOrder();
    await loginAs(first, "commandes", `/admin/commandes/${order.number}`);
    const second = await context.newPage();
    try {
      await second.goto(`/admin/commandes/${order.number}`);
      await first.getByRole("button", { name: "Confirmer la commande" }).click();
      await expect(first.getByRole("button", { name: "Commencer la préparation" })).toBeVisible();

      // Page du second agent restée sur l'ancienne version.
      await second.getByRole("button", { name: "Confirmer la commande" }).click();
      await expect(
        second.getByRole("status").filter({ hasText: "modifiée entre-temps" }),
      ).toBeVisible();
      await expect(second.getByRole("button", { name: "Commencer la préparation" })).toBeVisible();
    } finally {
      await second.close();
    }
  });

  test("tableau de bord : files cliquables vers la liste filtrée", async ({ page }) => {
    await createDemoOrder();
    await loginAs(page, "gestion");
    await expect(page.getByRole("heading", { name: "Vue d'ensemble" })).toBeVisible();
    await expectNoA11yViolations(page);
    await page
      .getByRole("link", { name: /^À confirmer/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/admin\/commandes\?file=a-confirmer$/);
    await expect(page.locator('a[aria-current="page"]', { hasText: "À confirmer" })).toBeVisible();
    await expectNoA11yViolations(page);
  });
});

test.describe("console d'équipe — affectation", () => {
  test("m'affecter, réaffecter, retrouver dans « Mes commandes » ; historique tracé", async ({
    page,
  }) => {
    const order = await createDemoOrder();
    await loginAs(page, "commandes", `/admin/commandes/${order.number}`);
    const assignee = page.getByTestId("order-assignee");
    await expect(assignee).toHaveText("Personne");
    await page.getByRole("button", { name: "M'affecter" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Vous suivez maintenant cette commande." }),
    ).toBeVisible();
    await expect(assignee).toContainText("Vous");
    await expect(page.getByRole("button", { name: "M'affecter" })).toHaveCount(0);
    const history = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Historique" }) });
    await expect(history.getByText(/^Affectée à /)).toBeVisible();
    await expectNoA11yViolations(page);

    await page.goto(`/admin/commandes?suivi=moi&q=${order.number}`);
    await expect(
      page.locator('a[aria-current="page"]', { hasText: "Mes commandes" }),
    ).toBeVisible();
    await expect(page.getByText("1 commande", { exact: false }).first()).toBeVisible();

    await page.goto(`/admin/commandes/${order.number}`);
    await waitForConsole(page);
    await page.getByLabel("Affecter à").selectOption({ label: "Personne (non affectée)" });
    await page.getByRole("button", { name: "Valider" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Commande désaffectée." }),
    ).toBeVisible();
    await expect(assignee).toHaveText("Personne");
    await expect(history.getByText("Désaffectée")).toBeVisible();
  });

  test("service client : voit le responsable, ne peut pas affecter", async ({ page }) => {
    const order = await createDemoOrder();
    await loginAs(page, "service-client", `/admin/commandes/${order.number}`);
    await expect(page.getByTestId("order-assignee")).toHaveText("Personne");
    await expect(page.getByText("Votre rôle permet de consulter, pas d'affecter.")).toBeVisible();
    await expect(page.getByLabel("Affecter à")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "M'affecter" })).toHaveCount(0);
  });
});

test.describe("console d'équipe — documents", () => {
  test("bon de préparation émis après confirmation, PDF privé, annulation motivée", async ({
    page,
  }) => {
    const order = await createDemoOrder();
    await loginAs(page, "commandes", `/admin/commandes/${order.number}`);
    const documents = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Documents" }) });
    await expect(
      documents.getByText("Les documents sont disponibles une fois la commande confirmée."),
    ).toBeVisible();

    await page.getByRole("button", { name: "Confirmer la commande" }).click();
    await documents.getByRole("button", { name: "Émettre le bon de préparation" }).click();
    await expect(documents.getByRole("status")).toContainText(
      /Bon de préparation BP-\d{4}-\d{6} émis/,
    );
    const link = documents.getByRole("link", { name: /^Bon de préparation BP-/ });
    await expect(link).toBeVisible();
    await expect(
      documents.getByRole("button", { name: "Émettre le reçu de paiement" }),
    ).toHaveCount(0);
    await expectNoA11yViolations(page);

    // Le PDF est servi à l'agent connecté, jamais mis en cache ni indexé.
    const href = await link.getAttribute("href");
    const response = await page.request.get(href ?? "");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("application/pdf");
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(response.headers()["x-robots-tag"]).toContain("noindex");
    expect((await response.body()).subarray(0, 5).toString("latin1")).toBe("%PDF-");

    // Émission répétée sans changement : même document.
    await documents.getByRole("button", { name: "Mettre à jour le bon de préparation" }).click();
    await expect(documents.getByRole("status")).toContainText("Déjà à jour");

    await documents.getByRole("button", { name: /^Annuler BP-/ }).click();
    const dialog = page.getByRole("dialog", { name: /^Annuler BP-/ });
    await dialog.getByRole("button", { name: "Annuler le document" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Indiquez le motif");
    await dialog.getByLabel("Motif (obligatoire)").fill("[DÉMO] Erreur de saisie");
    await dialog.getByRole("button", { name: "Annuler le document" }).click();
    await expect(documents.getByText("Annulé : [DÉMO] Erreur de saisie")).toBeVisible();
    const history = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Historique" }) });
    await expect(history.getByText(/^Document BP-.* annulé$/)).toBeVisible();
  });

  test("accès au PDF : visiteur renvoyé à la connexion, rôle catalogue refusé", async ({
    page,
  }) => {
    // Avant toute connexion : aucune session d'équipe dans ce contexte.
    const anonymous = await page.request.get("/admin/documents/BP-2026-000001", {
      maxRedirects: 0,
    });
    expect(anonymous.status()).toBe(307);
    expect(anonymous.headers()["location"]).toContain("/admin/connexion");
    expect(anonymous.headers()["cache-control"]).toContain("no-store");

    await loginAs(page, "catalogue");
    const refused = await page.request.get("/admin/documents/BP-2026-000001");
    expect(refused.status()).toBe(403);
  });
});

test.describe("console d'équipe — stock", () => {
  test("réception justifiée appliquée ; sortie au-delà du disponible refusée", async ({
    page,
  }, testInfo) => {
    const sku = await pickIsolatedSku(testInfo.project.name);
    await loginAs(page, "gestion", `/admin/stock`);
    await page.getByLabel("Rechercher un article").fill(sku);
    await page.getByRole("button", { name: "Rechercher" }).click();
    const row = page.getByRole("row").filter({ hasText: sku });
    await expect(row).toHaveCount(1);
    const before = Number(await row.getByRole("cell").nth(2).innerText());
    // La recherche recharge la page : attendre l'hydratation avant d'ouvrir le dialogue.
    await waitForConsole(page);

    await row.getByRole("button", { name: /Ajuster/ }).click();
    const dialog = page.getByRole("dialog", { name: "Ajuster le stock" });
    await dialog.getByLabel("Quantité").fill("2");
    await dialog.getByLabel("Justification (obligatoire)").fill("[DÉMO] Réception de test");
    await dialog.getByRole("button", { name: "Ajouter au stock" }).click();
    await expect(dialog).toBeHidden();
    await expect(row.getByRole("cell").nth(2)).toHaveText(String(before + 2));

    await row.getByRole("button", { name: /Ajuster/ }).click();
    await dialog.getByLabel("Casse ou perte").check();
    await dialog.getByLabel("Quantité").fill("9999");
    await dialog.getByLabel("Justification (obligatoire)").fill("[DÉMO] Sortie impossible");
    await dialog.getByRole("button", { name: "Retirer du stock" }).click();
    await expect(dialog.getByRole("alert")).toContainText("dépasserait le stock disponible");
    await expectNoA11yViolations(page);
  });
});

test.describe("console d'équipe — vente rapide", () => {
  test("remise au comptoir : même moteur, commande clôturée et historique attribué", async ({
    page,
  }) => {
    const sku = await pickInStockSku(3);
    await loginAs(page, "commandes", "/admin/vente-rapide");
    await expect(page.getByRole("heading", { level: 1, name: "Vente rapide" })).toBeVisible();

    // Validation serveur : rien n'est enregistré sans client.
    await page.getByLabel(/Rechercher un article/).fill(sku);
    const results = page.getByRole("list", { name: "Résultats" });
    await results
      .getByRole("button", { name: /^Ajouter/ })
      .first()
      .click();
    await expect(page.getByRole("list", { name: "Articles de la vente" })).toContainText(sku);
    await page.getByRole("button", { name: "Enregistrer la vente" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Certaines informations sont à corriger" }),
    ).toBeVisible();
    await expect(page.getByText("Nom du client requis")).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByLabel("Nom", { exact: true }).fill("[DÉMO] Client comptoir E2E");
    await page.getByLabel("Téléphone").fill("77 000 01 98");
    await expect(page.getByLabel("Paiement reçu")).toBeChecked();
    await expect(page.getByLabel("Paiement reçu")).toBeDisabled();
    await page.getByRole("button", { name: "Enregistrer la vente" }).click();

    const done = page.getByRole("heading", { name: /^Vente CT-\d{4}-\d{6} enregistrée$/ });
    await expect(done).toBeFocused();
    await expect(page.getByText("Vente fictive de démonstration [DÉMO]")).toBeVisible();
    await page.getByRole("link", { name: "Voir la commande" }).click();
    await expect(page).toHaveURL(/\/admin\/commandes\/CT-\d{4}-\d{6}$/);
    await expect(page.getByText("Vente rapide", { exact: false }).first()).toBeVisible();
    await expect(page.getByText("Remise au comptoir, sans livraison")).toBeVisible();
    await expect(page.getByText("Espèces")).toBeVisible();
    await expect(page.getByText("Commande : clôturée")).toBeVisible();
    await expect(page.getByText("Aucune étape en attente")).toBeVisible();
  });

  test("à livrer : zone exigée, commande confirmée dans « À préparer »", async ({ page }) => {
    const sku = await pickInStockSku(3);
    await loginAs(page, "gestion", "/admin/vente-rapide");
    await page.getByLabel(/Rechercher un article/).fill(sku);
    await page
      .getByRole("list", { name: "Résultats" })
      .getByRole("button", { name: /^Ajouter/ })
      .first()
      .click();
    await page.getByLabel("Nom", { exact: true }).fill("[DÉMO] Client WhatsApp E2E");
    await page.getByLabel("Téléphone").fill("77 000 01 97");
    await page.getByLabel("Canal").selectOption("whatsapp");
    await page.getByRole("radio", { name: /À livrer/ }).check();
    await page.getByLabel("Paiement", { exact: true }).selectOption("cash_on_delivery");
    await expect(page.getByLabel("Paiement reçu")).not.toBeChecked();
    await page.getByRole("button", { name: "Enregistrer la vente" }).click();
    await expect(page.getByText("Choisissez la zone de livraison.")).toBeVisible();

    await page.getByLabel("Zone de livraison").selectOption({ index: 1 });
    await page.getByRole("button", { name: "Enregistrer la vente" }).click();
    await expect(page.getByText("rejoint la file « À préparer »", { exact: false })).toBeVisible();
    await page.getByRole("link", { name: "Voir la commande" }).click();
    await expect(page.getByText("Commande : confirmée")).toBeVisible();
    await expect(page.getByRole("button", { name: "Commencer la préparation" })).toBeVisible();
  });

  test("service client : pas d'entrée Vente, accès direct refusé", async ({ page }) => {
    await loginAs(page, "service-client", "/admin");
    await expect(page.getByRole("link", { name: "Vente" })).toHaveCount(0);
    await page.goto("/admin/vente-rapide");
    await expect(page.getByRole("heading", { name: "Accès non autorisé" })).toBeVisible();
  });
});

test.describe("console d'équipe — catalogue", () => {
  test("brouillon fictif créé, publié, variante ajoutée, puis archivé ; la boutique le marque fictif", async ({
    page,
  }, testInfo) => {
    const name = `[DÉMO] Trépied E2E ${testInfo.project.name} ${randomUUID().slice(0, 6)}`;
    await loginAs(page, "catalogue", "/admin/catalogue/nouveau");
    await expectNoA11yViolations(page);

    await page.getByRole("button", { name: "Créer le brouillon" }).click();
    await expect(page.getByText("Le nom est obligatoire.")).toBeVisible();

    await page.getByLabel("Nom du produit").fill(name);
    await page.getByLabel("Catégorie").selectOption({ label: "Trépieds" });
    await page.getByLabel("Prix (F CFA)").fill("12 500");
    await page.getByRole("button", { name: "Créer le brouillon" }).click();
    await expect(page).toHaveURL(/\/admin\/catalogue\/[0-9a-f-]{36}\?cree=1$/);
    await expect(page.getByText("Brouillon créé (fictif, démonstration)")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

    await page.getByRole("button", { name: "Publier sur la boutique" }).click();
    await expect(
      page.getByRole("button", { name: "Retirer de la vente (brouillon)" }),
    ).toBeVisible();

    // Prix barré inférieur : refusé (aucune fausse promotion), puis corrigé.
    await page.getByRole("button", { name: "Ajouter une variante" }).click();
    const dialog = page.getByRole("dialog", { name: "Ajouter une variante" });
    await dialog.getByLabel("Nom de la variante").fill("Noir");
    await dialog.getByLabel("Prix (F CFA)").fill("13 000");
    await dialog.getByLabel("Prix barré (F CFA)").fill("12 000");
    await dialog.getByRole("button", { name: "Ajouter" }).click();
    await expect(
      dialog.getByText("Le prix barré doit être réel et supérieur au prix"),
    ).toBeVisible();
    await dialog.getByLabel("Prix barré (F CFA)").fill("15 000");
    await dialog.getByRole("button", { name: "Ajouter" }).click();
    await expect(dialog).toBeHidden();
    const variants = page.getByRole("table", { name: /^Variantes de/ });
    await expect(variants.getByRole("rowheader", { name: /^Noir/ })).toBeVisible();
    await expectNoA11yViolations(page);

    const productUrl = page.url();
    await page.getByRole("link", { name: "Voir sur la boutique" }).click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(page.getByText("Produit fictif [DÉMO] créé dans la console")).toBeVisible();
    const storefrontUrl = page.url();

    await page.goto(productUrl);
    await page.getByRole("button", { name: "Archiver" }).click();
    await page
      .getByRole("dialog", { name: "Archiver ce produit ?" })
      .getByRole("button", { name: "Archiver" })
      .click();
    await expect(page.getByRole("button", { name: "Restaurer en brouillon" })).toBeVisible();
    await expect(page.getByLabel("Nom du produit")).toBeDisabled();

    const response = await page.goto(storefrontUrl);
    expect(response?.status()).toBe(404);
  });

  test("service client : consultation seule, création refusée", async ({ page }) => {
    await loginAs(page, "service-client", "/admin/catalogue");
    await expect(page.getByRole("heading", { level: 1, name: "Catalogue" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Nouveau produit" })).toHaveCount(0);
    await page
      .getByRole("table", { name: "Produits du catalogue" })
      .getByRole("link")
      .first()
      .click();
    await expect(page.getByRole("heading", { name: "Variantes et prix" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Enregistrer" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Ajouter une variante" })).toHaveCount(0);
    await expect(page.getByLabel("Nom du produit")).toBeDisabled();
    await page.goto("/admin/catalogue/nouveau");
    await expect(page.getByRole("heading", { name: "Accès non autorisé" })).toBeVisible();
  });
});

test.describe("console d'équipe — marques et codes-barres", () => {
  test("marque fictive créée puis associée ; code-barres interne généré puis retiré", async ({
    page,
  }, testInfo) => {
    const suffix = `${testInfo.project.name} ${randomUUID().slice(0, 6)}`;
    const brand = `[DÉMO] Marque E2E ${suffix}`;
    await loginAs(page, "catalogue", "/admin/catalogue");
    await page.getByRole("link", { name: "Marques" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Marques" })).toBeVisible();
    await waitForConsole(page);
    await expectNoA11yViolations(page);
    await page.getByLabel("Nom de la nouvelle marque").fill(brand);
    await page.getByRole("button", { name: "Créer la marque" }).click();
    await expect(page.getByText("Marque créée (fictive, démonstration).")).toBeVisible();
    await expect(page.getByLabel(`Nom de la marque ${brand}`)).toBeVisible();

    await page.goto("/admin/catalogue/nouveau");
    await waitForConsole(page);
    await page.getByLabel("Nom du produit").fill(`[DÉMO] Produit marque E2E ${suffix}`);
    await page.getByLabel("Prix (F CFA)").fill("8 000");
    await page.getByRole("button", { name: "Créer le brouillon" }).click();
    await expect(page).toHaveURL(/\/admin\/catalogue\/[0-9a-f-]{36}\?cree=1$/);
    await waitForConsole(page);

    await page.getByLabel("Marque", { exact: true }).selectOption({ label: `${brand} [DÉMO]` });
    await page.getByRole("button", { name: "Enregistrer la marque" }).click();
    // Le bouton est aussi désactivé pendant l'envoi : attendre la fin de l'action et du
    // rafraîchissement (nouvelle version du produit) avant l'étape suivante.
    await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Enregistrer la marque" })).toBeDisabled();

    await page.getByRole("button", { name: /^Générer un code interne/ }).click();
    const barcode = page.getByLabel(/^Code-barres de /);
    await expect(barcode).toHaveValue(/^20\d{11}$/);
    await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
    await expectNoA11yViolations(page);
    await page.getByRole("button", { name: /^Retirer/ }).click();
    await expect(barcode).toHaveValue("");
    await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Générer un code interne/ })).toBeVisible();

    await barcode.fill("4006381333932");
    await page.getByRole("button", { name: /^Enregistrer le code-barres/ }).click();
    await expect(page.getByText(/clé de contrôle exacte/)).toBeVisible();
  });
});

test.describe("console d'équipe — compatibilité appareils", () => {
  test("modèle fictif créé ; vérification avec preuve obligatoire, puis retrait", async ({
    page,
  }, testInfo) => {
    const suffix = `${testInfo.project.name} ${randomUUID().slice(0, 6)}`;
    const device = `[DÉMO] Téléphone E2E ${suffix}`;
    await loginAs(page, "catalogue", "/admin/catalogue/appareils");
    await page.getByLabel("Nom du nouveau modèle").fill(device);
    await page.getByLabel("Famille (facultatif)").fill("Téléphones");
    await page.getByRole("button", { name: "Créer le modèle" }).click();
    await expect(page.getByText("Modèle créé (fictif, démonstration).")).toBeVisible();
    await expect(page.getByLabel(`Nom du modèle ${device}`)).toBeVisible();
    // Les modèles relevés sur le site officiel ne sont pas renommables en démonstration.
    await expect(page.getByLabel("Nom du modèle AirPods 4")).toHaveCount(0);
    await expectNoA11yViolations(page);

    await page.goto("/admin/catalogue/nouveau");
    await waitForConsole(page);
    await page.getByLabel("Nom du produit").fill(`[DÉMO] Produit compatibilité E2E ${suffix}`);
    await page.getByLabel("Prix (F CFA)").fill("6 000");
    await page.getByRole("button", { name: "Créer le brouillon" }).click();
    await expect(page).toHaveURL(/\/admin\/catalogue\/[0-9a-f-]{36}\?cree=1$/);
    await waitForConsole(page);
    await expect(page.getByText("Aucune compatibilité connue")).toBeVisible();

    await page
      .getByLabel("Modèle d'appareil")
      .selectOption({ label: `Téléphones — ${device} [DÉMO]` });
    await page.getByLabel("Résultat de la vérification").selectOption({ label: "Non compatible" });
    await page.getByLabel("Comment l'avez-vous vérifié ?").fill("court");
    await page.getByRole("button", { name: "Enregistrer la vérification" }).click();
    await expect(
      page.getByText("Décrivez la vérification faite (10 caractères au moins)."),
    ).toBeVisible();

    await page
      .getByLabel("Comment l'avez-vous vérifié ?")
      .fill("Essai fictif : le connecteur ne s'insère pas");
    await page.getByRole("button", { name: "Enregistrer la vérification" }).click();
    await expect(page.getByText("Vérification enregistrée.")).toBeVisible();
    await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
    const row = page.getByRole("listitem").filter({ hasText: device });
    await expect(row.getByText("Non compatible", { exact: true })).toBeVisible();
    await expect(row.getByText("[DÉMO]", { exact: true })).toBeVisible();
    await expect(row.getByText(/Vérifiée par l'équipe — Essai fictif/)).toBeVisible();
    await expectNoA11yViolations(page);

    await row.getByRole("button", { name: /^Retirer/ }).click();
    await expect(page.getByText("Aucune compatibilité connue")).toBeVisible();
  });
});

test.describe("console d'équipe — photos produits", () => {
  test("fichier refusé, droit d'usage exigé, photo fictive envoyée, réordonnée, servie selon la visibilité", async ({
    page,
    request,
  }, testInfo) => {
    const name = `[DÉMO] Photos E2E ${testInfo.project.name} ${randomUUID().slice(0, 6)}`;
    await loginAs(page, "catalogue", "/admin/catalogue/nouveau");
    await page.getByLabel("Nom du produit").fill(name);
    await page.getByLabel("Catégorie").selectOption({ label: "Trépieds" });
    await page.getByLabel("Prix (F CFA)").fill("8 000");
    await page.getByRole("button", { name: "Créer le brouillon" }).click();
    await expect(page).toHaveURL(/\/admin\/catalogue\/[0-9a-f-]{36}\?cree=1$/);
    await waitForConsole(page);
    await expect(page.getByText("Aucune photo : la boutique affiche")).toBeVisible();

    const fileInput = page.getByLabel("Fichier", { exact: true });
    const add = page.getByRole("button", { name: "Ajouter la photo" });

    // Un SVG déguisé en image : refusé par la signature, pas par l'extension.
    await fileInput.setInputFiles({
      name: "piege.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      ),
    });
    await page
      .getByRole("textbox", { name: "Texte alternatif", exact: true })
      .fill("Trépied déplié");
    await page.getByRole("checkbox", { name: /droit d'utiliser/ }).check();
    await add.click();
    await expect(
      page.getByText("Format refusé : JPEG, PNG ou WebP uniquement.").first(),
    ).toBeVisible();

    // Vraie photo, mais droit d'usage non confirmé : refusé.
    const photo = await sharp({
      create: { width: 900, height: 600, channels: 3, background: "#2563eb" },
    })
      .jpeg()
      .toBuffer();
    await fileInput.setInputFiles({ name: "trepied.jpg", mimeType: "image/jpeg", buffer: photo });
    await page.getByRole("checkbox", { name: /droit d'utiliser/ }).uncheck();
    await add.click();
    await expect(page.getByText("Confirmez avoir le droit d'utiliser cette photo.")).toBeVisible();

    await page.getByRole("checkbox", { name: /droit d'utiliser/ }).check();
    await add.click();
    await expect(page.getByText("Photo ajoutée (fictive, démonstration).")).toBeVisible();
    await expect(page.locator("[aria-busy=true]")).toHaveCount(0);

    await fileInput.setInputFiles({ name: "scene.jpg", mimeType: "image/jpeg", buffer: photo });
    await page
      .getByRole("textbox", { name: "Texte alternatif", exact: true })
      .fill("Trépied sur une table");
    await page.getByLabel("Type de photo").selectOption({ label: "En situation" });
    await page.getByRole("checkbox", { name: /droit d'utiliser/ }).check();
    await add.click();
    await expect(page.getByText("Photo ajoutée (fictive, démonstration).")).toBeVisible();
    await expect(page.locator("[aria-busy=true]")).toHaveCount(0);

    const list = page.getByRole("list", { name: "Photos du produit, dans l'ordre" });
    await expect(list.getByRole("listitem")).toHaveCount(2);
    await list.getByRole("button", { name: "Monter la photo 2" }).click();
    await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
    await expect(page.getByLabel("Texte alternatif de la photo 1")).toHaveValue(
      "Trépied sur une table",
    );
    await expectNoA11yViolations(page);

    // Brouillon : l'équipe lit la photo (réponse privée), un visiteur ne la trouve pas.
    const src = await list.getByRole("img").first().getAttribute("src");
    expect(src).toMatch(/^\/media\/[0-9a-f-]{36}-thumb\.webp$/);
    const staffRes = await page.request.get(src ?? "");
    expect(staffRes.status()).toBe(200);
    expect(staffRes.headers()["content-type"]).toBe("image/webp");
    expect(staffRes.headers()["cache-control"]).toContain("no-store");
    // Fixture `request` : identifiants de préproduction, sans la session d'équipe de la page.
    const visitor = request;
    expect((await visitor.get(src ?? "")).status()).toBe(404);
    expect((await visitor.get("/media/..%2F..%2Fetc%2Fpasswd")).status()).toBe(404);

    // Publié : la photo devient publique et la fiche la signale fictive.
    await page.getByRole("button", { name: "Publier sur la boutique" }).click();
    await expect(
      page.getByRole("button", { name: "Retirer de la vente (brouillon)" }),
    ).toBeVisible();
    const publicRes = await visitor.get(src ?? "");
    expect(publicRes.status()).toBe(200);
    expect(publicRes.headers()["cache-control"]).toContain("immutable");

    await page.getByRole("link", { name: "Voir sur la boutique" }).click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(page.getByTestId("photo-demo-note")).toBeVisible();
    const shown = page.getByRole("img", { name: "Trépied sur une table" }).first();
    await expect(shown).toBeVisible();
    await expect
      .poll(() => shown.evaluate((img) => (img as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
  });
});

test.describe("console d'équipe — import du catalogue", () => {
  test("CSV : aperçu sans écriture, rejet expliqué, confirmation, rapport téléchargeable", async ({
    page,
  }, testInfo) => {
    const name = `[DÉMO] Import E2E ${testInfo.project.name} ${randomUUID().slice(0, 6)}`;
    const csv = [
      "produit;variante;prix_xof;categorie",
      `${name};Noir;4 500;Trépieds`,
      `${name};Blanc;4 500;Trépieds`,
      `${name} sans prix;Noir;;Trépieds`,
    ].join("\r\n");
    await loginAs(page, "catalogue", "/admin/catalogue");
    await page.getByRole("link", { name: "Importer" }).click();
    await expect(page).toHaveURL(/\/admin\/catalogue\/import$/);
    await waitForConsole(page);
    await expectNoA11yViolations(page);

    await page.getByLabel(/Fichier à importer/).setInputFiles({
      name: "import-e2e.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv, "utf8"),
    });
    await page.getByRole("button", { name: "Analyser le fichier" }).click();
    await expect(page).toHaveURL(/\/admin\/catalogue\/import\?lot=[0-9a-f-]{36}$/);
    await waitForConsole(page);
    await expect(page.getByRole("heading", { level: 1, name: "Aperçu de l'import" })).toBeVisible();
    await expect(
      page
        .getByText("Prix obligatoire pour une création.", { exact: false })
        .filter({ visible: true }),
    ).toBeVisible();
    await expectNoA11yViolations(page);

    // Rien n'est encore au catalogue.
    await page.goto(`/admin/catalogue?q=${encodeURIComponent(name)}`);
    await expect(page.getByRole("link", { name })).toHaveCount(0);
    await page.goBack();
    await waitForConsole(page);

    await page.getByRole("link", { name: "Rejets" }).click();
    // Tableau (bureau) ou cartes (mobile) : seul le badge visible compte.
    await expect(page.getByText("Rejetée", { exact: true }).filter({ visible: true })).toHaveCount(
      1,
    );
    await expect(page.getByText("Création", { exact: true }).filter({ visible: true })).toHaveCount(
      0,
    );

    await page.getByRole("button", { name: "Appliquer 2 lignes" }).click();
    const dialog = page.getByRole("dialog", { name: "Appliquer l'import ?" });
    await expect(dialog.getByText("1 ligne rejetée")).toBeVisible();
    await dialog.getByRole("button", { name: "Confirmer l'import" }).click();
    await expect(page.getByRole("heading", { name: "Import appliqué" })).toBeVisible();

    // Même méthode que pour les PDF : l'adresse du lien est lue avec la session de la page
    // (l'événement « download » n'est pas émis de façon fiable par WebKit sous Linux).
    const href = await page
      .getByRole("link", { name: "Télécharger le rapport (CSV)" })
      .getAttribute("href");
    const report = await page.request.get(href ?? "");
    expect(report.status()).toBe(200);
    expect(report.headers()["content-disposition"]).toMatch(
      /^attachment; filename="rapport-import-/,
    );
    expect(report.headers()["cache-control"]).toContain("no-store");
    const text = await report.text();
    expect(text).toContain("Création");
    expect(text).toContain("Rejetée");

    await page.getByRole("link", { name: /import-e2e/ }).click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(page.getByText("Brouillon", { exact: true }).first()).toBeVisible();
  });

  test("export CSV : colonnes selon le rôle, filtres de la liste respectés", async ({ page }) => {
    await loginAs(page, "direction", "/admin/catalogue?statut=publies");
    const exportLink = page.getByRole("link", { name: "Exporter" });
    await expect(exportLink).toHaveAttribute("href", "/admin/catalogue/export?statut=publies");
    const owner = await page.request.get((await exportLink.getAttribute("href")) ?? "");
    expect(owner.status()).toBe(200);
    expect(owner.headers()["content-disposition"]).toMatch(/^attachment; filename="catalogue-/);
    expect(owner.headers()["cache-control"]).toContain("no-store");
    const [ownerHeader, ...ownerRows] = (await owner.text()).replace(/^\uFEFF/, "").split("\r\n");
    expect(ownerHeader).toContain("cout_xof");
    expect(ownerHeader).toContain("disponible");
    expect(ownerRows.filter(Boolean).every((line) => line.includes(";publie;"))).toBe(true);

    await page.context().clearCookies();
    await loginAs(page, "service-client", "/admin/catalogue");
    const support = await page.request.get("/admin/catalogue/export");
    const supportHeader = (await support.text()).replace(/^\uFEFF/, "").split("\r\n")[0];
    expect(supportHeader).not.toContain("cout_xof");
    expect(supportHeader).not.toContain("disponible");
  });

  test("service client : import refusé, modèle refusé", async ({ page }) => {
    await loginAs(page, "service-client", "/admin/catalogue");
    await expect(page.getByRole("link", { name: "Importer" })).toHaveCount(0);
    await page.goto("/admin/catalogue/import");
    await expect(page.getByRole("heading", { name: "Accès non autorisé" })).toBeVisible();
    const response = await page.request.get("/admin/catalogue/import/modele");
    expect(response.status()).toBe(403);
  });
});

test.describe("console d'équipe — recherche globale", () => {
  test("Ctrl+K : une commande retrouvée par son numéro s'ouvre au clavier", async ({ page }) => {
    const order = await createDemoOrder();
    await loginAs(page, "gestion", "/admin");
    await page.keyboard.press("Control+K");
    const dialog = page.getByRole("dialog", { name: "Recherche globale" });
    await expect(dialog).toBeVisible();
    const input = dialog.getByRole("combobox");
    await expect(input).toBeFocused();
    // Sans saisie : raccourcis filtrés par rôle, dont la vente rapide pour la gestion.
    await expect(dialog.getByRole("option", { name: /Nouvelle vente rapide/ })).toBeVisible();

    await input.fill(order.number);
    const hit = dialog.getByRole("option", { name: new RegExp(order.number) });
    await expect(hit).toBeVisible();
    await expect(dialog.getByRole("status")).toHaveText("1 résultat.");
    await expectNoA11yViolations(page);
    await input.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/admin/commandes/${order.number}$`));
    await expect(dialog).toBeHidden();
  });

  test("service client : raccourcis et résultats limités à ses droits ; Échap ferme", async ({
    page,
  }) => {
    await loginAs(page, "service-client", "/admin");
    await page
      .getByRole("button", { name: /^Recherche globale/ })
      .filter({ visible: true })
      .first()
      .click();
    const dialog = page.getByRole("dialog", { name: "Recherche globale" });
    const input = dialog.getByRole("combobox");
    await expect(input).toBeFocused();
    await expect(dialog.getByRole("option", { name: /Commandes/ }).first()).toBeVisible();
    await expect(dialog.getByRole("option", { name: /Nouvelle vente rapide/ })).toHaveCount(0);
    await expect(dialog.getByRole("option", { name: /Nouveau produit/ })).toHaveCount(0);
    await expect(dialog.getByRole("option", { name: /^Stock/ })).toHaveCount(0);

    await input.fill("airpods");
    await expect(dialog.getByRole("group", { name: "Produits" })).toBeVisible();
    await input.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("rôle catalogue : aucune commande, même par numéro exact", async ({ page }) => {
    const order = await createDemoOrder();
    await loginAs(page, "catalogue", "/admin");
    await page.keyboard.press("Control+K");
    const dialog = page.getByRole("dialog", { name: "Recherche globale" });
    await dialog.getByRole("combobox").fill(order.number);
    await expect(
      dialog.getByText(`Aucune commande ni aucun produit pour « ${order.number} ».`),
    ).toBeVisible();
    await expect(dialog.getByRole("group", { name: "Commandes" })).toHaveCount(0);
  });
});
