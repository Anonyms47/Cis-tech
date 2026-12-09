# Sécurité

Référentiel : OWASP Top 10 / ASVS (niveau 2 visé). Principe : **le serveur et la base décident**.

## Contrôles réellement en place (phase 0)

| Risque                       | Contrôle                                                                                                                                | Vérification                              |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Contrôle d'accès défaillant  | RLS sur toutes les tables, permissions en base, `requirePermission()` (getClaims + RPC)                                                 | 41 assertions SQL                         |
| Escalade de privilèges       | Pas d'auto-modification de `staff_members` ; `is_demo` / `user_id` client protégés                                                      | Tests SQL                                 |
| Manipulation des prix        | Aucune écriture client sur `orders` ; prix figés ; triggers d'immutabilité ; totaux contraints                                          | Tests SQL                                 |
| Manipulation des quantités   | `quantity` 1–999, contrôles TS (`lineTotal`), réservation atomique                                                                      | Tests unitaires + SQL + concurrence       |
| Accès aux commandes d'autrui | RLS `owns_customer` / `owns_order`                                                                                                      | Tests SQL                                 |
| Fichiers malveillants        | Bucket : types MIME + 5 Mio ; écriture équipe uniquement ; chemins contraints                                                           | Test SQL (refus client)                   |
| Injection SQL                | Client Supabase paramétré ; aucune concaténation SQL côté app ; `search_path=''`                                                        | Revue                                     |
| XSS                          | Échappement React ; `react/no-danger` en erreur ; CSP                                                                                   | Lint + E2E en-têtes                       |
| CSRF                         | Server Actions Next (contrôle d'origine intégré) ; cookies Supabase `SameSite=Lax`                                                      | Par conception                            |
| Exposition de données        | `variant_costs` isolée ; disponibilité sans quantités ; `/api/health` booléens ; erreurs génériques                                     | Tests                                     |
| Fuites de secrets            | Schéma env : clé secrète jamais `NEXT_PUBLIC_*` ; `server-only` ; ESLint `no-restricted-imports` ; `pnpm secrets:scan` ; gitleaks en CI | Tests + scan                              |
| Dépendances vulnérables      | `pnpm audit` (CI, niveau high) ; Dependabot                                                                                             | 0 vulnérabilité au 09/12/2026             |
| Abus d'API                   | Module de limitation de débit (règles provisoires)                                                                                      | Tests unitaires — **non branché** (D-012) |
| Journalisation               | Logger JSON avec expurgation (mots de passe, jetons, e-mail, téléphone, adresse)                                                        | Tests                                     |

## En-têtes HTTP (`src/config/security-headers.ts`)

CSP (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`,
`form-action 'self'`, `upgrade-insecure-requests`, Supabase seul domaine externe autorisé),
HSTS 2 ans (hors dev), `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`,
`Permissions-Policy` restrictive, `COOP same-origin`, `X-Robots-Tag` hors production indexable,
`X-Powered-By` supprimé.

## Risques résiduels

1. **CSP `script-src 'unsafe-inline'`** (D-007) : nécessaire au rendu statique de Next sans nonce.
   Option : CSP à nonce (rendu dynamique de toutes les pages) — arbitrage performance/sécurité en phase 1.
2. **Limitation de débit** non active en production (mémoire non partagée en serverless).
3. **Basic Auth** de préproduction : à doubler par la protection de déploiement Vercel.
4. **Fichiers `public/brand/`** accessibles sans authentification en préproduction (nécessaire à
   l'optimiseur d'images ; contenu non confidentiel). Ne rien placer de confidentiel dans `public/`.
5. **ESLint 9** hors support (outil de dev).
6. Rafraîchissement de session Supabase dans `proxy.ts` à ajouter avec l'authentification.
7. Tests RLS réalisés sur un **stub** de Supabase : à rejouer sur un vrai projet.

## Exigences pour les phases suivantes

- Toute Server Action / Route Handler : validation Zod, `requirePermission()` si admin,
  `requireRealOperation()` si effet réel, limitation de débit si sensible, erreurs `toPublicError`.
- Aucun mot de passe administrateur en dur : comptes créés via Supabase Auth, rôle attribué par
  un propriétaire (`users.manage`).
- Jamais de données clients réelles en démonstration.
- `createSupabaseAdminClient()` (clé secrète, contourne RLS) uniquement pour des traitements de
  confiance, jamais pour servir un utilisateur sans contrôle préalable.
