# Tests

| Niveau          | Outil                            | Commande             | Contenu                                                                                                                                                                                    |
| --------------- | -------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unitaires       | Vitest (node)                    | `pnpm test`          | env, en-têtes, Basic Auth, montants, téléphones, dates, logger, erreurs, limitation de débit, mode démo, WhatsApp, tokens (contrastes, synchro), ressources de marque, synchro permissions |
| Composants      | Vitest + Testing Library (jsdom) | `pnpm test`          | Button, IconButton, Input, Price, Logo, DemoBanner                                                                                                                                         |
| Intégration BDD | PostgreSQL éphémère + SQL        | `pnpm test:db`       | 9 migrations, seed, 70 assertions RLS/intégrité, concurrence                                                                                                                               |
| End-to-end      | Playwright + axe                 | `pnpm test:e2e`      | Restriction d'accès, en-têtes, robots, manifeste, 404, lab, validation serveur, mouvement réduit, clavier, responsive, a11y                                                                |
| Couverture      | v8                               | `pnpm test:coverage` | `src/**` hors généré et `app/`                                                                                                                                                             |

## Projets Playwright

`desktop-chromium`, `desktop-firefox`, `desktop-webkit`, `mobile-android` (Pixel 7),
`mobile-iphone` (iPhone 15). En CI : tous. En local : seuls ceux dont le navigateur est installé
(les autres sont **listés comme ignorés**, jamais comptés réussis).

Les E2E tournent sur un **build de production** configuré comme la préproduction
(`APP_ENV=preview`, Basic Auth de test, `ENABLE_LAB=true`).

## Limites

- Le test BDD utilise un **stub** de Supabase (`tests/db/00_supabase_stub.sql`) : rôles,
  `auth.uid()`, `storage` minimal. À compléter par des tests sur un vrai projet (préproduction).
- PostgreSQL 16 localement vs 17 prévu chez Supabase.
- Tests métier complets (panier, commande…) à écrire avec les fonctionnalités.
