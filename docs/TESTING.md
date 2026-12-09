# Tests

| Niveau          | Outil                            | Commande             | Contenu                                                                                                                                                                                                                                                                                                                    |
| --------------- | -------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unitaires       | Vitest (node)                    | `pnpm test`          | env, en-têtes, Basic Auth, montants, téléphones, dates, logger, erreurs, limitation de débit, mode démo, WhatsApp, tokens (contrastes **en contexte** clair/sombre, synchro), marques vectorielles (octogone régulier, SVG inertes, statut provisoire), CSP à nonce, limitation de débit (faux Redis), synchro permissions |
| Composants      | Vitest + Testing Library (jsdom) | `pnpm test`          | Button, IconButton, Input, Price, Logo (déclinaisons, Micro Mark, nom accessible), DemoBanner                                                                                                                                                                                                                              |
| Intégration BDD | PostgreSQL éphémère + SQL        | `pnpm test:db`       | 9 migrations, seed, 70 assertions RLS/intégrité, concurrence                                                                                                                                                                                                                                                               |
| End-to-end      | Playwright + axe                 | `pnpm test:e2e`      | Restriction d'accès (y compris `_next/static`, `brand/`, optimiseur), en-têtes, CSP à nonce, limitation de débit, robots, manifeste, 404, lab, validation serveur, mouvement réduit, clavier, responsive, a11y                                                                                                             |
| Couverture      | v8                               | `pnpm test:coverage` | `src/**` hors généré et `app/`                                                                                                                                                                                                                                                                                             |

## Projets Playwright

`desktop-chromium`, `desktop-firefox`, `desktop-webkit`, `mobile-android` (Pixel 7),
`mobile-iphone` (iPhone 15). En CI : tous. En local : seuls ceux dont le navigateur est installé
(les autres sont **listés comme ignorés**, jamais comptés réussis).

Les E2E tournent sur un **build de production** configuré comme la préproduction
(`APP_ENV=preview`, Basic Auth de test, `ENABLE_LAB=true`).

## Vérification des marques

`pnpm brand:marks` (régénère, reproductible) puis `pnpm brand:verify` : rendu Chromium des SVG
et comparaison pixel à pixel (IoU) avec l'original et la variante 01 ;
superpositions dans `docs/brand/verification/`.

## Limites

- Le test BDD utilise un **stub** de Supabase (`tests/db/00_supabase_stub.sql`) : rôles,
  `auth.uid()`, `storage` minimal. **Pas une validation Supabase** : liste des vérifications à rejouer dans
  `docs/DATABASE_SCHEMA.md`.
- PostgreSQL 16 localement vs 17 prévu chez Supabase.
- Firefox, WebKit et iPhone simulé : non exécutés dans l'environnement de travail (navigateurs
  absents, installation interdite) ; exécutés par la CI une fois le dépôt poussé.
- Tests métier complets (panier, commande…) à écrire avec les fonctionnalités.
