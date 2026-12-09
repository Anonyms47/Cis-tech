import { describe, expect, it } from "vitest";

import {
  isIndexingAllowed,
  isLabEnabled,
  isSupabaseConfigured,
  parseEnv,
} from "@/config/env.schema";
import { makeEnv } from "@tests/support/env";

describe("schéma d'environnement", () => {
  it("applique des valeurs par défaut sûres (démo active, tout réel désactivé)", () => {
    const env = parseEnv({});
    expect(env.APP_ENV).toBe("development");
    expect(env.DEMO_MODE).toBe(true);
    expect(env.ENABLE_REAL_ORDERS).toBe(false);
    expect(env.ENABLE_REAL_PAYMENTS).toBe(false);
    expect(env.ENABLE_REAL_NOTIFICATIONS).toBe(false);
    expect(env.ALLOW_INDEXING).toBe(false);
  });

  it("traite les chaînes vides comme des valeurs absentes", () => {
    const env = parseEnv({
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
    });
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBeUndefined();
    expect(isSupabaseConfigured(env)).toBe(false);
  });

  it("refuse les booléens ambigus", () => {
    expect(() => parseEnv({ DEMO_MODE: "yes" })).toThrow(/DEMO_MODE/);
    expect(() => parseEnv({ DEMO_MODE: "1" })).toThrow(/DEMO_MODE/);
  });

  it.each(["ENABLE_REAL_ORDERS", "ENABLE_REAL_PAYMENTS", "ENABLE_REAL_NOTIFICATIONS"])(
    "interdit %s=true en mode démonstration",
    (flag) => {
      expect(() => parseEnv({ DEMO_MODE: "true", [flag]: "true" })).toThrow(new RegExp(flag));
    },
  );

  it("interdit l'indexation en démonstration et hors production", () => {
    expect(() => parseEnv({ ALLOW_INDEXING: "true" })).toThrow(/ALLOW_INDEXING/);
    expect(() =>
      parseEnv({ APP_ENV: "development", DEMO_MODE: "false", ALLOW_INDEXING: "true" }),
    ).toThrow(/production/);
  });

  it("n'autorise l'indexation qu'en production hors démo et sur option explicite", () => {
    const prod = parseEnv({ APP_ENV: "production", DEMO_MODE: "false", ALLOW_INDEXING: "true" });
    expect(isIndexingAllowed(prod)).toBe(true);
    expect(isIndexingAllowed(parseEnv({ APP_ENV: "production", DEMO_MODE: "false" }))).toBe(false);
    expect(isIndexingAllowed(parseEnv({ APP_ENV: "production" }))).toBe(false);
  });

  it("exige une restriction d'accès robuste en préproduction", () => {
    expect(() => parseEnv({ APP_ENV: "preview" })).toThrow(/restriction d'accès/);
    expect(() =>
      parseEnv({
        APP_ENV: "preview",
        PREVIEW_BASIC_AUTH_USER: "demo",
        PREVIEW_BASIC_AUTH_PASSWORD: "court",
      }),
    ).toThrow(/trop court/);
    const env = parseEnv({
      APP_ENV: "preview",
      PREVIEW_BASIC_AUTH_USER: "demo",
      PREVIEW_BASIC_AUTH_PASSWORD: "x".repeat(24),
    });
    expect(env.APP_ENV).toBe("preview");
  });

  it("gère l'accès au laboratoire selon l'environnement", () => {
    expect(isLabEnabled(makeEnv())).toBe(true);
    const preview = {
      APP_ENV: "preview",
      PREVIEW_BASIC_AUTH_USER: "u",
      PREVIEW_BASIC_AUTH_PASSWORD: "p".repeat(20),
    };
    expect(isLabEnabled(makeEnv(preview))).toBe(false);
    expect(isLabEnabled(makeEnv({ ...preview, ENABLE_LAB: "true" }))).toBe(true);
    expect(isLabEnabled(makeEnv({ APP_ENV: "production" }))).toBe(false);
    expect(() => parseEnv({ APP_ENV: "production", ENABLE_LAB: "true" })).toThrow(/production/);
  });

  it("détecte une clé secrète placée dans une variable publique", () => {
    expect(() =>
      parseEnv({
        NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_abc",
      }),
    ).toThrow(/exposée au navigateur/);
  });

  it("exige l'URL et la clé publishable Supabase ensemble", () => {
    expect(() => parseEnv({ NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co" })).toThrow(
      /vont ensemble/,
    );
  });

  it("ne divulgue jamais les valeurs dans les messages d'erreur", () => {
    const secret = "sb_secret_FAKEVAL"; // fixture volontairement courte (non assimilable à une vraie clé)
    try {
      parseEnv({
        NEXT_PUBLIC_SUPABASE_URL: "https://a.supabase.co",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: secret,
      });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain("FAKEVAL");
    }
  });
});
