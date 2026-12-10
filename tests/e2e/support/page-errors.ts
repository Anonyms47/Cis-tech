import type { Page } from "@playwright/test";

/**
 * Exceptions non interceptées d'une page, sauf un cas connu de WebKit : quand le test change
 * de page pendant un préchargement Next.js (`?_rsc=`), WebKit transforme la requête annulée
 * en « Fetch API cannot load … due to access control checks ». Seules les requêtes RSC de la
 * MÊME origine sont ignorées ; toute autre exception reste une erreur (voir D-043, D-047).
 */
export function collectPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    if (isAbortedRscPrefetch(error.message, page.url())) return;
    errors.push(error.message);
  });
  return errors;
}

export function isAbortedRscPrefetch(message: string, pageUrl: string): boolean {
  const match = /(\S+[?&]_rsc=\S*) due to access control checks\.?$/.exec(message);
  if (!match?.[1]) return false;
  let host: string;
  try {
    host = new URL(pageUrl).host;
  } catch {
    return false;
  }
  return host !== "" && match[1].includes(`${host}/`);
}
