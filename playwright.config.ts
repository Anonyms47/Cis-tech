import { existsSync } from "node:fs";

import { chromium, defineConfig, devices, firefox, webkit, type Project } from "@playwright/test";

/**
 * Tests end-to-end sur un BUILD DE PRODUCTION configuré comme la préproduction
 * (APP_ENV=preview : restriction d'accès active, démonstration, noindex).
 *
 * Navigateurs : tous les projets sont exécutés en CI. En local, les projets dont le
 * navigateur n'est pas installé sont ignorés et signalés (jamais comptés comme réussis).
 */
const PORT = 3100;
const BASE_URL = `http://localhost:${PORT}`;

// Identifiants de TEST uniquement (aucune valeur de production).
export const E2E_CREDENTIALS = { username: "e2e", password: "e2e-preview-password-not-a-secret" };

const browsers = { chromium, firefox, webkit } as const;
const isInstalled = (name: keyof typeof browsers) => {
  try {
    return existsSync(browsers[name].executablePath());
  } catch {
    return false;
  }
};

/**
 * Chaque projet simule un visiteur distinct (adresse de la plage de documentation RFC 5737) :
 * sans cela, les cinq navigateurs exécutés en parallèle partageraient la même clé de
 * limitation de débit et déclencheraient « Trop de tentatives » à tort. Les limites de
 * l'application ne sont pas relâchées ; les tests qui les éprouvent fixent leur propre adresse.
 */
const visitor = (n: number) => ({ extraHTTPHeaders: { "x-forwarded-for": `203.0.113.${n}` } });

const allProjects: (Project & { browser: keyof typeof browsers })[] = [
  {
    name: "desktop-chromium",
    browser: "chromium",
    use: { ...devices["Desktop Chrome"], ...visitor(11) },
  },
  {
    name: "desktop-firefox",
    browser: "firefox",
    use: { ...devices["Desktop Firefox"], ...visitor(12) },
  },
  {
    name: "desktop-webkit",
    browser: "webkit",
    use: { ...devices["Desktop Safari"], ...visitor(13) },
  },
  { name: "mobile-android", browser: "chromium", use: { ...devices["Pixel 7"], ...visitor(14) } },
  { name: "mobile-iphone", browser: "webkit", use: { ...devices["iPhone 15"], ...visitor(15) } },
];

const projects = process.env.CI ? allProjects : allProjects.filter((p) => isInstalled(p.browser));
const skipped = allProjects.filter((p) => !projects.includes(p)).map((p) => p.name);
if (skipped.length > 0) {
  console.warn(`[playwright] Projets IGNORÉS (navigateur non installé) : ${skipped.join(", ")}`);
}

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  ...(process.env.CI ? { workers: 2 } : {}),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE_URL,
    // « always » : Firefox et WebKit n'envoient sinon les identifiants qu'après un défi 401,
    // compté à tort comme une erreur réseau par les tests.
    httpCredentials: { ...E2E_CREDENTIALS, send: "always" },
    locale: "fr-SN",
    timezoneId: "Africa/Dakar",
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: projects.map(({ browser: _browser, ...project }) => project),
  webServer: {
    command: `pnpm build && pnpm start --port ${PORT}`,
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
    // /api/health est protégé : Playwright considère 401 comme « serveur prêt ».
    env: {
      APP_ENV: "preview",
      NEXT_PUBLIC_APP_URL: BASE_URL,
      DEMO_MODE: "true",
      ENABLE_LAB: "true",
      PREVIEW_BASIC_AUTH_USER: E2E_CREDENTIALS.username,
      PREVIEW_BASIC_AUTH_PASSWORD: E2E_CREDENTIALS.password,
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});
