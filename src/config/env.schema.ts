/**
 * Schéma des variables d'environnement.
 *
 * Module PUR (aucun import serveur) : utilisé par `next.config.ts`, `env.server.ts`
 * et les tests. Les invariants de sécurité du mode démonstration sont vérifiés ici,
 * au démarrage : une configuration incohérente fait échouer le build / le serveur.
 */
import { z } from "zod";

import { isCisTechPublicNumber } from "./business";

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

    // Base de données (D-026) — connexion serveur ; le rôle `app_server` endosse anon /
    // authenticated / service_role par transaction : la RLS s'applique. Serveur uniquement.
    DATABASE_URL: optionalNonEmpty.pipe(z.url({ protocol: /^postgres(ql)?$/ }).optional()),
    /** Signature HMAC des jetons de suivi de commande (≥ 32 caractères aléatoires). */
    ORDER_TOKEN_SECRET: optionalNonEmpty.pipe(
      z.string().min(32, "32 caractères minimum.").optional(),
    ),
    /** Signature des cookies de session de l'adaptateur de démonstration (≥ 32 caractères). */
    SESSION_SECRET: optionalNonEmpty.pipe(z.string().min(32, "32 caractères minimum.").optional()),
    /**
     * Mot de passe commun des comptes d'équipe FICTIFS (D-028). Développement / démonstration
     * uniquement : interdit en production, inutilisé dès que Supabase Auth est configuré.
     */
    DEMO_STAFF_PASSWORD: optionalNonEmpty.pipe(
      z.string().min(12, "12 caractères minimum.").optional(),
    ),

    // Limitation de débit distribuée (D-012) — API REST « Redis over HTTP ». Serveur uniquement.
    RATE_LIMIT_REDIS_REST_URL: optionalNonEmpty.pipe(z.url({ protocol: /^https$/ }).optional()),
    RATE_LIMIT_REDIS_REST_TOKEN: optionalNonEmpty,
    /**
     * Magasin de limitation adossé à PostgreSQL (D-059) : alternative distribuée à Redis,
     * utilisable seulement si DATABASE_URL est défini.
     */
    RATE_LIMIT_USE_DATABASE: booleanFlag(false),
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

    // HSTS et upgrade-insecure-requests dépendent de l'URL : hors poste local, HTTPS obligatoire.
    const appUrl = new URL(env.NEXT_PUBLIC_APP_URL);
    const isLocalHost = ["localhost", "127.0.0.1", "[::1]"].includes(appUrl.hostname);
    if (env.APP_ENV !== "development" && appUrl.protocol !== "https:" && !isLocalHost) {
      issue(
        "NEXT_PUBLIC_APP_URL",
        "La préproduction et la production doivent être servies en HTTPS.",
      );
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
    if (env.RATE_LIMIT_USE_DATABASE && !env.DATABASE_URL) {
      issue("RATE_LIMIT_USE_DATABASE", "RATE_LIMIT_USE_DATABASE exige DATABASE_URL.");
    }
    if (needsDistributedStore && !(hasStoreUrl && hasStoreToken) && !env.RATE_LIMIT_USE_DATABASE) {
      issue(
        "RATE_LIMIT_REDIS_REST_URL",
        "Un magasin de limitation de débit distribué est obligatoire en production et pour les opérations réelles.",
      );
    }

    if (env.DEMO_WHATSAPP_NUMBER && isCisTechPublicNumber(env.DEMO_WHATSAPP_NUMBER)) {
      issue(
        "DEMO_WHATSAPP_NUMBER",
        "Le numéro de test ne peut pas être un numéro public de CIS-TECH.",
      );
    }
    if (env.DATABASE_URL && !env.ORDER_TOKEN_SECRET) {
      issue(
        "ORDER_TOKEN_SECRET",
        "ORDER_TOKEN_SECRET est obligatoire dès que DATABASE_URL est défini.",
      );
    }
    if (env.DEMO_STAFF_PASSWORD) {
      if (env.APP_ENV === "production" || !env.DEMO_MODE) {
        issue(
          "DEMO_STAFF_PASSWORD",
          "Les comptes d'équipe fictifs sont réservés à la démonstration.",
        );
      }
      if (!env.SESSION_SECRET) {
        issue("SESSION_SECRET", "SESSION_SECRET est obligatoire avec DEMO_STAFF_PASSWORD.");
      }
    }
    if (
      env.ORDER_TOKEN_SECRET &&
      env.SESSION_SECRET &&
      env.ORDER_TOKEN_SECRET === env.SESSION_SECRET
    ) {
      issue("SESSION_SECRET", "SESSION_SECRET et ORDER_TOKEN_SECRET doivent être distincts.");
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

/**
 * Accès protégé par mot de passe (Basic Auth) : toujours en préproduction, et partout où des
 * identifiants de préproduction sont configurés. Source unique pour le proxy et le layout.
 */
export function isAccessGated(env: Env): boolean {
  // Le schéma refuse une préproduction sans identifiants : leur présence suffit.
  return Boolean(env.PREVIEW_BASIC_AUTH_USER && env.PREVIEW_BASIC_AUTH_PASSWORD);
}

/** Laboratoire technique : développement toujours, préproduction sur option, jamais en production. */
export function isLabEnabled(env: Env): boolean {
  if (env.APP_ENV === "production") return false;
  return env.APP_ENV === "development" || env.ENABLE_LAB;
}

export function isDistributedRateLimitConfigured(env: Env): boolean {
  return isRedisRateLimitConfigured(env) || isDatabaseRateLimitConfigured(env);
}

export function isRedisRateLimitConfigured(env: Env): boolean {
  return Boolean(env.RATE_LIMIT_REDIS_REST_URL && env.RATE_LIMIT_REDIS_REST_TOKEN);
}

export function isDatabaseRateLimitConfigured(env: Env): boolean {
  return env.RATE_LIMIT_USE_DATABASE && Boolean(env.DATABASE_URL);
}

/** Comptes d'équipe fictifs (D-028) : démonstration hors production, sans Supabase Auth. */
export function isDemoStaffAuthEnabled(env: Env): boolean {
  return (
    env.APP_ENV !== "production" &&
    env.DEMO_MODE &&
    Boolean(env.DEMO_STAFF_PASSWORD && env.SESSION_SECRET) &&
    !isSupabaseConfigured(env)
  );
}

export function isSupabaseConfigured(env: Env): boolean {
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}
