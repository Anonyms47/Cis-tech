import { describe, expect, it } from "vitest";

import {
  isIndexingAllowed,
  isDemoStaffAuthEnabled,
  isAccessGated,
  isDistributedRateLimitConfigured,
  isLabEnabled,
  isSupabaseConfigured,
  parseEnv,
} from "@/config/env.schema";
import { makeEnv, TEST_RATE_LIMIT_STORE as STORE } from "@tests/support/env";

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
    const prod = parseEnv({
      APP_ENV: "production",
      DEMO_MODE: "false",
      ALLOW_INDEXING: "true",
      ...STORE,
    });
    expect(isIndexingAllowed(prod)).toBe(true);
    expect(
      isIndexingAllowed(parseEnv({ APP_ENV: "production", DEMO_MODE: "false", ...STORE })),
    ).toBe(false);
    expect(isIndexingAllowed(parseEnv({ APP_ENV: "production", ...STORE }))).toBe(false);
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

  it("impose HTTPS hors poste local en préproduction et en production", () => {
    const preview = {
      APP_ENV: "preview",
      PREVIEW_BASIC_AUTH_USER: "demo",
      PREVIEW_BASIC_AUTH_PASSWORD: "x".repeat(24),
    };
    expect(() => parseEnv({ ...preview, NEXT_PUBLIC_APP_URL: "http://demo.example.com" })).toThrow(
      /HTTPS/,
    );
    expect(() =>
      parseEnv({ APP_ENV: "production", NEXT_PUBLIC_APP_URL: "http://cis.example.com", ...STORE }),
    ).toThrow(/HTTPS/);
    // Recette locale d'un build de production (tests de bout en bout).
    expect(parseEnv({ ...preview, NEXT_PUBLIC_APP_URL: "http://localhost:3100" }).APP_ENV).toBe(
      "preview",
    );
    expect(parseEnv({ ...preview, NEXT_PUBLIC_APP_URL: "https://demo.example.com" }).APP_ENV).toBe(
      "preview",
    );
  });

  it("signale l'accès protégé par mot de passe (proxy et manifeste)", () => {
    expect(isAccessGated(makeEnv())).toBe(false);
    expect(
      isAccessGated(
        makeEnv({
          APP_ENV: "preview",
          PREVIEW_BASIC_AUTH_USER: "u",
          PREVIEW_BASIC_AUTH_PASSWORD: "p".repeat(20),
        }),
      ),
    ).toBe(true);
    expect(isAccessGated(makeEnv({ APP_ENV: "production", ...STORE }))).toBe(false);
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
    expect(isLabEnabled(makeEnv({ APP_ENV: "production", ...STORE }))).toBe(false);
    expect(() => parseEnv({ APP_ENV: "production", ENABLE_LAB: "true", ...STORE })).toThrow(
      /laboratoire/,
    );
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

  describe("limitation de débit distribuée", () => {
    const store = STORE;

    it("exige l'URL et le jeton ensemble, en HTTPS", () => {
      expect(() => parseEnv({ RATE_LIMIT_REDIS_REST_URL: "https://redis.example.test" })).toThrow(
        /vont ensemble/,
      );
      expect(() =>
        parseEnv({ ...store, RATE_LIMIT_REDIS_REST_URL: "http://redis.test" }),
      ).toThrow();
      expect(isDistributedRateLimitConfigured(parseEnv(store))).toBe(true);
    });

    it("est obligatoire en production et pour les opérations réelles", () => {
      expect(() => parseEnv({ APP_ENV: "production", DEMO_MODE: "false" })).toThrow(
        /magasin de limitation de débit distribué/,
      );
      expect(() => parseEnv({ DEMO_MODE: "false", ENABLE_REAL_ORDERS: "true" })).toThrow(
        /magasin de limitation de débit distribué/,
      );
      expect(() => parseEnv({ APP_ENV: "production", DEMO_MODE: "false", ...store })).not.toThrow();
    });

    it("accepte la base de données comme magasin distribué (D-059)", () => {
      const db = {
        DATABASE_URL: "postgres://app_server@127.0.0.1:54330/cistech",
        ORDER_TOKEN_SECRET: "o".repeat(32),
      };
      expect(() => parseEnv({ RATE_LIMIT_USE_DATABASE: "true" })).toThrow(/exige DATABASE_URL/);
      const env = parseEnv({
        APP_ENV: "production",
        DEMO_MODE: "false",
        RATE_LIMIT_USE_DATABASE: "true",
        ...db,
      });
      expect(isDistributedRateLimitConfigured(env)).toBe(true);
      expect(isDistributedRateLimitConfigured(parseEnv(db))).toBe(false);
    });
  });

  it("n'accepte qu'un numéro WhatsApp de démonstration au format E.164", () => {
    expect(() => parseEnv({ DEMO_WHATSAPP_NUMBER: "77 000 00 00" })).toThrow(/E\.164/);
    expect(parseEnv({ DEMO_WHATSAPP_NUMBER: "+221700000000" }).DEMO_WHATSAPP_NUMBER).toBe(
      "+221700000000",
    );
  });

  describe("base de données et comptes d'équipe fictifs (D-026, D-028)", () => {
    const secretA = "a".repeat(32);
    const secretB = "b".repeat(32);
    const db = "postgres://app_server@127.0.0.1:54330/cistech";

    it("exige un secret de jeton de suivi dès qu'une base est configurée", () => {
      expect(() => parseEnv({ DATABASE_URL: db })).toThrow(/ORDER_TOKEN_SECRET est obligatoire/);
      expect(() => parseEnv({ DATABASE_URL: db, ORDER_TOKEN_SECRET: secretA })).not.toThrow();
      expect(() =>
        parseEnv({ DATABASE_URL: "mysql://x@y/z", ORDER_TOKEN_SECRET: secretA }),
      ).toThrow();
    });

    it("refuse des secrets courts ou identiques", () => {
      expect(() => parseEnv({ ORDER_TOKEN_SECRET: "court" })).toThrow(/32 caractères/);
      expect(() => parseEnv({ ORDER_TOKEN_SECRET: secretA, SESSION_SECRET: secretA })).toThrow(
        /distincts/,
      );
    });

    it("réserve les comptes fictifs à la démonstration hors production", () => {
      const staff = { DEMO_STAFF_PASSWORD: "mot-de-passe-long", SESSION_SECRET: secretB };
      expect(isDemoStaffAuthEnabled(parseEnv(staff))).toBe(true);
      expect(() => parseEnv({ DEMO_STAFF_PASSWORD: "mot-de-passe-long" })).toThrow(
        /SESSION_SECRET est obligatoire/,
      );
      expect(() => parseEnv({ ...staff, DEMO_MODE: "false" })).toThrow(
        /réservés à la démonstration/,
      );
      expect(() => parseEnv({ ...staff, APP_ENV: "production", ...STORE })).toThrow(
        /réservés à la démonstration/,
      );
      // Dès que Supabase Auth est configuré, l'adaptateur fictif est désactivé.
      const withSupabase = parseEnv({
        ...staff,
        NEXT_PUBLIC_SUPABASE_URL: "https://exemple.supabase.co",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
      });
      expect(isDemoStaffAuthEnabled(withSupabase)).toBe(false);
    });
  });
});
