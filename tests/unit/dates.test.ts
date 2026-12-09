import { describe, expect, it } from "vitest";

import { formatDate, formatDateTime } from "@/lib/locale/dates";

describe("dates (Africa/Dakar)", () => {
  it("formate en français, dans le fuseau de Dakar (UTC+0, sans heure d'été)", () => {
    const date = new Date("2026-07-14T23:30:00Z");
    expect(formatDate(date)).toBe("14 juillet 2026");
    expect(formatDateTime(date)).toBe("14 juillet 2026 à 23:30");
  });

  it("ne dépend pas du fuseau du serveur (le changement de jour suit Dakar)", () => {
    // Minuit UTC = minuit à Dakar, même si le serveur tournait en Europe/Paris.
    expect(formatDate(new Date("2026-12-31T23:59:00Z"))).toBe("31 décembre 2026");
  });
});
