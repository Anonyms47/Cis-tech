/**
 * Schéma des variables d'environnement.
 *
 * Module PUR (aucun import serveur) : utilisé par `next.config.ts`, `env.server.ts`
 * et les tests. Les invariants de sécurité du mode démonstration sont vérifiés ici,
 * au démarrage : une configuration incohérente fait échouer le build / le serveur.
 */
import { z } from "zod";

export const APP_ENVIRONMENTS = ["development", "preview", "production"] as const;
export type AppEnvironment = (typeof APP_ENVIRONMENTS)[number];

/** Booléen explicite : seules les chaînes "true" / "false" sont acceptées. */
const booleanFlag = (defaultValue: boolean) =>
  z
    .enum(["true", "false"])
    .default(defaultValue ? "true" : "false")
    .transform((value) => value === "true");

const optionalNonEmpty = z
  .string()
  .trim()
  .transform((value) => (value === "" ? undefined : value))
  .optional();

const optionalUrl = optionalNonEmpty.pipe(z.url({ protocol: /^https?$/ }).optional());

export const envSchema = z
  .object({
    APP_ENV: z.enum(APP_ENVIRONMENTS).default("development"),
    NEXT_PUBLIC_APP_URL: z.url({ protocol: /^https?$/ }).default("http://localhost:3000"),

    // Supabase — https://supabase.com/docs/guides/api/api-keys
    NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optionalNonEmpty,
    /** Clé secrète (`sb_secret_…`), équivalent moderne de `service_role`. Serveur uniquement. */
    SUPABASE_SECRET_KEY: optionalNonEmpty,

    // Isolation de la démonstration
    DEMO_MODE: booleanFlag(true),
    ENABLE_REAL_ORDERS: booleanFlag(false),
    ENABLE_REAL_PAYMENTS: booleanFlag(false),
    ENABLE_REAL_NOTIFICATIONS: booleanFlag(false),
    /** Autorisation explicite d'indexation. Refusée tant que DEMO_MODE est actif. */
    ALLOW_INDEXING: booleanFlag(false),
    /** Laboratoire technique `/lab`. Interdit en production. */
    ENABLE_LAB: booleanFlag(false),

    // Restriction d'accès des déploiements privés (préproduction / démonstration)
    PREVIEW_BASIC_AUTH_USER: optionalNonEmpty,
    PREVIEW_BASIC_AUTH_PASSWORD: optionalNonEmpty,

    // Numéro WhatsApp utilisé en démonstration : JAMAIS celui de CIS-TECH (format E.164).
    DEMO_WHATSAPP_NUMBER: optionalNonEmpty.pipe(
      z
        .string()
        .regex(/^\+[1-9]\d{7,14}$/, "Format E.164 attendu (ex. +221…).")
        .optional(),
    ),

    // Limitation de débit distribuée (D-012) — API REST « Redis over HTTP ». Serveur uniquement.
    RATE_LIMIT_REDIS_REST_URL: optionalNonEmpty.pipe(z.url({ protocol: /^https$/ }).optional()),
    RATE_LIMIT_REDIS_REST_TOKEN: optionalNonEmpty,
  })
  .superRefine((env, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });

    if (env.DEMO_MODE) {
      for (const flag of [
        "ENABLE_REAL_ORDERS",
        "ENABLE_REAL_PAYMENTS",
        "ENABLE_REAL_NOTIFICATIONS",
      ] as const) {
        if (env[flag]) issue(flag, `${flag} doit rester à false tant que DEMO_MODE=true.`);
      }
      if (env.ALLOW_INDEXING)
        issue("ALLOW_INDEXING", "L'indexation est interdite en démonstration.");
    }

    if (env.APP_ENV !== "production" && env.ALLOW_INDEXING) {
      issue("ALLOW_INDEXING", "Seule la production peut autoriser l'indexation.");
    }

    if (env.APP_ENV === "production" && env.ENABLE_LAB) {
      issue("ENABLE_LAB", "Le laboratoire technique est interdit en production.");
    }

    if (env.APP_ENV === "preview") {
      if (!env.PREVIEW_BASIC_AUTH_USER || !env.PREVIEW_BASIC_AUTH_PASSWORD) {
        issue(
          "PREVIEW_BASIC_AUTH_PASSWORD",
          "La préproduction exige une restriction d'accès (PREVIEW_BASIC_AUTH_USER / _PASSWORD).",
        );
      } else if (env.PREVIEW_BASIC_AUTH_PASSWORD.length < 16) {
        issue("PREVIEW_BASIC_AUTH_PASSWORD", "Mot de passe de préproduction trop court (16 min).");
      }
    }

    const hasStoreUrl = Boolean(env.RATE_LIMIT_REDIS_REST_URL);
    const hasStoreToken = Boolean(env.RATE_LIMIT_REDIS_REST_TOKEN);
    if (hasStoreUrl !== hasStoreToken) {
      issue(
        "RATE_LIMIT_REDIS_REST_TOKEN",
        "RATE_LIMIT_REDIS_REST_URL et RATE_LIMIT_REDIS_REST_TOKEN vont ensemble.",
      );
    }
    // Une limitation en mémoire est contournable en serverless : interdite là où elle protège
    // des opérations réelles.
    const needsDistributedStore =
      env.APP_ENV === "production" || env.ENABLE_REAL_ORDERS || env.ENABLE_REAL_PAYMENTS;
    if (needsDistributedStore && !(hasStoreUrl && hasStoreToken)) {
      issue(
        "RATE_LIMIT_REDIS_REST_URL",
        "Un magasin de limitation de débit distribué est obligatoire en production et pour les opérations réelles.",
      );
    }

    const hasUrl = Boolean(env.NEXT_PUBLIC_SUPABASE_URL);
    const hasKey = Boolean(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    if (hasUrl !== hasKey) {
      issue(
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
        "NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY vont ensemble.",
      );
    }
    if (env.SUPABASE_SECRET_KEY?.startsWith("sb_publishable_")) {
      issue(
        "SUPABASE_SECRET_KEY",
        "Une clé publishable a été fournie à la place de la clé secrète.",
      );
    }
    if (env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_secret_")) {
      issue(
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
        "Clé SECRÈTE détectée dans une variable publique : elle serait exposée au navigateur.",
      );
    }
  });

export type Env = z.infer<typeof envSchema>;

export type EnvSource = Record<string, string | undefined>;

/** Analyse et valide l'environnement. Lève une erreur lisible (sans valeurs) si invalide. */
export function parseEnv(source: EnvSource): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((i) => `  - ${i.path.join(".") || "(racine)"} : ${i.message}`)
      .join("\n");
    throw new Error(`Configuration d'environnement invalide :\n${details}`);
  }
  return result.data;
}

/** Indique si la plateforme peut être indexée par les moteurs de recherche. */
export function isIndexingAllowed(env: Env): boolean {
  return env.APP_ENV === "production" && !env.DEMO_MODE && env.ALLOW_INDEXING;
}

/** Laboratoire technique : développement toujours, préproduction sur option, jamais en production. */
export function isLabEnabled(env: Env): boolean {
  if (env.APP_ENV === "production") return false;
  return env.APP_ENV === "development" || env.ENABLE_LAB;
}

export function isDistributedRateLimitConfigured(env: Env): boolean {
  return Boolean(env.RATE_LIMIT_REDIS_REST_URL && env.RATE_LIMIT_REDIS_REST_TOKEN);
}

export function isSupabaseConfigured(env: Env): boolean {
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}
