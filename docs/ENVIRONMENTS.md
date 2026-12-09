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
