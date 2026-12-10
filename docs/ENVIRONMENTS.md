# Environnements et variables

|             | Développement local                 | Préproduction / démonstration                                        | Production future                   |
| ----------- | ----------------------------------- | -------------------------------------------------------------------- | ----------------------------------- |
| `APP_ENV`   | `development`                       | `preview`                                                            | `production`                        |
| `DEMO_MODE` | `true`                              | `true`                                                               | `false` (après contrat)             |
| Accès       | libre (localhost)                   | **Basic Auth obligatoire** (validé au démarrage) + protection Vercel | public                              |
| Indexation  | interdite                           | interdite                                                            | `ALLOW_INDEXING=true` explicite     |
| `/lab`      | actif                               | si `ENABLE_LAB=true`                                                 | **interdit** (refusé par le schéma) |
| Supabase    | projet local (CLI) ou projet de dev | projet dédié démo                                                    | projet dédié production             |
| Données     | seed fictif                         | seed fictif, purgeable                                               | réelles                             |

## Variables (`.env.example`)

Validées par `src/config/env.schema.ts` **au build et au démarrage**. Une configuration
incohérente bloque le déploiement (message sans valeurs).

| Variable                                              | Exposée navigateur | Description                                                                                               |
| ----------------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------- |
| `APP_ENV`                                             | non                | development / preview / production                                                                        |
| `NEXT_PUBLIC_APP_URL`                                 | oui                | URL canonique                                                                                             |
| `NEXT_PUBLIC_SUPABASE_URL`                            | oui                | URL du projet                                                                                             |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`                | oui                | Clé `sb_publishable_…` (protégée par RLS)                                                                 |
| `SUPABASE_SECRET_KEY`                                 | **jamais**         | Clé `sb_secret_…` (remplace `service_role`) — contourne RLS                                               |
| `DEMO_MODE`                                           | non                | Mode démonstration                                                                                        |
| `ENABLE_REAL_ORDERS` / `_PAYMENTS` / `_NOTIFICATIONS` | non                | Forcés à `false` si démo                                                                                  |
| `ALLOW_INDEXING`                                      | non                | Production hors démo uniquement                                                                           |
| `ENABLE_LAB`                                          | non                | Laboratoire en préproduction                                                                              |
| `PREVIEW_BASIC_AUTH_USER` / `_PASSWORD`               | non                | Obligatoires en preview (mot de passe ≥ 16)                                                               |
| `DEMO_WHATSAPP_NUMBER`                                | non                | Numéro de **test interne**, format E.164 ; jamais celui de CIS-TECH                                       |
| `RATE_LIMIT_REDIS_REST_URL` / `_TOKEN`                | **jamais**         | Store distribué de limitation de débit (https) ; **obligatoire** en production et avec opérations réelles |

Invariants vérifiés : démo ⇒ aucune opération réelle ; indexation ⇒ production hors démo ;
lab ⇒ jamais en production ; URL et clé publishable ensemble ; clé secrète jamais dans une
variable publique (détection du préfixe `sb_secret_`) ; store de limitation de débit
distribué en production et dès qu'une opération réelle est activée.

**Important :** les pages sont rendues par requête (CSP à nonce, D-022), mais la validation
du schéma et les en-têtes statiques ont lieu au build : un build par environnement
(comportement Vercel par défaut).

## Développement local

```bash
cp .env.example .env.local
pnpm dev                    # http://localhost:3000 — laboratoire : /lab
pnpm exec supabase start    # optionnel : stack Supabase locale (nécessite Docker)
```

## Projet Supabase de démonstration (D-041)

- Nom `cis-tech-demo`, référence `prrozznlcvbsfecmdjcj`, région eu-west-3 (Paris), offre gratuite.
- URL publique : `https://prrozznlcvbsfecmdjcj.supabase.co`. La clé publishable se récupère dans
  le tableau de bord (Project Settings → API keys) ; elle n'est pas secrète mais n'est pas versionnée.
- Schéma : les migrations de `supabase/migrations/` y sont appliquées à l'identique, dans l'ordre.
  Toute nouvelle migration doit y être appliquée **après** avoir passé `pnpm test:db`.
- Données : **aucune** pour l'instant. Pour charger le catalogue observé et les fixtures `[DÉMO]`
  depuis un poste qui atteint Postgres (le conteneur de développement n'y parvient pas) :

```bash
export DATABASE_URL='postgresql://postgres.prrozznlcvbsfecmdjcj:<mot de passe>@aws-0-eu-west-3.pooler.supabase.com:5432/postgres'
for f in supabase/seed.sql supabase/seeds/*.sql; do psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"; done
```

- Ne jamais charger `scripts/db/dev-fixtures.sql` tel quel : les comptes d'équipe fictifs doivent
  être créés dans Supabase Auth (invitation), avec MFA, et sans mot de passe versionné.
- Le mot de passe de la base et la clé secrète se saisissent dans `.env.local` ou dans les
  réglages de l'hébergeur, **jamais** dans un message ni un fichier versionné.
