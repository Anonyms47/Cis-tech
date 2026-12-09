import "server-only";

import postgres, { type Sql, type TransactionSql } from "postgres";

import { getServerEnv } from "@/config/env.server";
import { AppError } from "@/lib/errors";

/**
 * Accès PostgreSQL côté serveur (D-026).
 *
 * Le rôle de connexion (`app_server` en local, rôle dédié sur Supabase) n'a AUCUN droit
 * propre : chaque transaction endosse explicitement `anon`, `authenticated` ou
 * `service_role` et pose les claims JWT, exactement comme PostgREST. Les politiques RLS
 * s'appliquent donc à toutes les lectures et écritures, quel que soit le code appelant.
 */

export type DbRole = "anon" | "authenticated" | "service_role";

export type DbActor =
  | { role: "anon" }
  | { role: "authenticated"; userId: string }
  /** Réservé aux procédures serveur contrôlées (création de commande). Jamais depuis l'IA. */
  | { role: "service_role" };

type DbTypes = { bigint: number };
export type Tx = TransactionSql<DbTypes>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const globalForDb = globalThis as typeof globalThis & { __cisSql?: Sql<DbTypes> };

export function isDatabaseConfigured(): boolean {
  return Boolean(getServerEnv().DATABASE_URL);
}

function getSql(): Sql<DbTypes> {
  const url = getServerEnv().DATABASE_URL;
  if (!url) throw new AppError("INTERNAL", "DATABASE_URL n'est pas configuré.");
  // Réutilisé entre rechargements à chaud en développement.
  const sql = (globalForDb.__cisSql ??= postgres(url, {
    max: 5,
    idle_timeout: 20,
    connect_timeout: 5,
    // Compatible avec un pooler en mode transaction (Supabase Supavisor).
    prepare: false,
    // Les montants sont des entiers XOF (bigint) : on les lit en `number` uniquement
    // s'ils restent des entiers sûrs, sinon erreur (jamais d'arrondi silencieux).
    types: {
      bigint: {
        to: 20,
        from: [20],
        serialize: (value: number | bigint) => value.toString(),
        parse: (value: string) => {
          const n = Number(value);
          if (!Number.isSafeInteger(n)) throw new RangeError("Entier hors plage sûre.");
          return n;
        },
      },
    },
    onnotice: () => undefined,
  }));
  return sql;
}

function claimsFor(actor: DbActor): string {
  if (actor.role === "authenticated") {
    if (!UUID.test(actor.userId)) throw new AppError("UNAUTHENTICATED", "Identifiant invalide.");
    return JSON.stringify({ sub: actor.userId, role: "authenticated" });
  }
  return JSON.stringify({ role: actor.role });
}

/**
 * Exécute `fn` dans une transaction où le rôle et l'identité de `actor` sont endossés.
 * `set local` garantit qu'ils ne survivent pas à la transaction (connexion poolée sûre).
 */
export async function withActor<T>(actor: DbActor, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const sql = getSql();
  const claims = claimsFor(actor);
  const result = await sql.begin(async (tx) => {
    // Nom de rôle issu d'une union fermée : aucune entrée utilisateur interpolée.
    await tx.unsafe(`set local role ${actor.role}`);
    await tx`select set_config('request.jwt.claims', ${claims}, true)`;
    return fn(tx);
  });
  return result as T;
}

export const asVisitor: DbActor = { role: "anon" };
export const asUser = (userId: string): DbActor => ({ role: "authenticated", userId });
export const asService: DbActor = { role: "service_role" };
