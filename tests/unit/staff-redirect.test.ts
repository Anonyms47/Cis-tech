import { describe, expect, it } from "vitest";

import { safeAdminPath } from "@/features/staff/redirect";
import { formatAge } from "@/lib/locale/dates";
import { formatPhoneDisplay } from "@/lib/locale/phone";

describe("retour après connexion (anti-redirection ouverte)", () => {
  it("accepte les chemins internes de la console", () => {
    expect(safeAdminPath("/admin")).toBe("/admin");
    expect(safeAdminPath("/admin/commandes?file=a-confirmer")).toBe(
      "/admin/commandes?file=a-confirmer",
    );
  });

  it.each([
    undefined,
    "",
    "https://exemple.com/admin",
    "//exemple.com/admin",
    "/admin//exemple.com",
    "/\\exemple.com",
    "/admin\\..\\x",
    "/administrateur",
    "/boutique",
    "/admin/connexion?suite=/admin",
    "/admin\u0000",
    `/admin/${"a".repeat(400)}`,
  ])("refuse %s", (value) => {
    expect(safeAdminPath(value)).toBe("/admin");
  });
});

describe("affichage console", () => {
  it("ancienneté lisible", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    expect(formatAge(new Date("2026-12-10T11:59:40Z"), now)).toBe("à l'instant");
    expect(formatAge(new Date("2026-12-10T11:48:00Z"), now)).toBe("il y a 12 min");
    expect(formatAge(new Date("2026-12-10T09:00:00Z"), now)).toBe("il y a 3 h");
    expect(formatAge(new Date("2026-12-08T09:00:00Z"), now)).toBe("il y a 2 j");
  });

  it("numéro sénégalais lisible, autre numéro inchangé", () => {
    expect(formatPhoneDisplay("+221770000111")).toBe("+221 77 000 01 11");
    expect(formatPhoneDisplay("+33612345678")).toBe("+33612345678");
  });
});
