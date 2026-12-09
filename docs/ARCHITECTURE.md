# Architecture

**Monolithe modulaire Next.js** (App Router) + **Supabase** (PostgreSQL, Auth, Storage).
Pas de micro-services : disproportionné pour une boutique de cette taille.

## Arborescence réelle (phase 0)

```
cis-tech/
├── .github/workflows/ci.yml       CI (qualité, BDD, build, E2E, gitleaks)
├── brand-source/original-pack/    Originaux du logo, LECTURE SEULE + SHA256SUMS
├── docs/                          Documentation (ce dossier)
├── public/brand/                  Déclinaisons GÉNÉRÉES du logo (+ manifest.json)
├── scripts/
│   ├── brand/build_brand_assets.py   Génération reproductible des logos/icônes
│   ├── db/test-migrations.sh         PostgreSQL éphémère + tests SQL
│   └── security/scan-secrets.mjs     Détection de secrets
├── src/
│   ├── app/
│   │   ├── (storefront)/page.tsx     Page d'attente temporaire (PAS l'accueil)
│   │   ├── (internal)/lab/           Laboratoire technique (jamais en production)
│   │   ├── api/health/route.ts       Sonde de santé (`{status:"ok"}` seul en production)
│   │   ├── layout.tsx, error.tsx, global-error.tsx, not-found.tsx
│   │   └── robots.ts, manifest.ts
│   ├── components/
│   │   ├── ui/          Button, IconButton, Input, Badge, Skeleton
│   │   ├── layout/      Container, Section
│   │   ├── brand/       Logo (SVG inline) + brand-marks.generated.ts
│   │   ├── commerce/    Price (fondation provisoire)
│   │   ├── shared/      DemoBanner, SkipLink
│   │   └── animations/  MotionProvider, Reveal
│   ├── config/          env.schema (pur) / env.server / env.client, locale, site, security-headers
│   ├── lib/             commerce/money, locale/{phone,dates}, security/{basic-auth,rate-limit},
│   │                    supabase/{client,server,admin}, motion/, whatsapp/, logger, errors, utils/
│   ├── server/          auth/{permissions,require-permission}, demo/{policy,guard},
│   │                    security/rate-limit (enforceRateLimit)
│   ├── styles/          tokens.css, globals.css, fonts.ts
│   └── proxy.ts         Restriction d'accès des déploiements privés (Next 16)
├── supabase/            config.jsonc, migrations/ (9), seed.sql
└── tests/               unit/, components/, db/, e2e/, support/
```

Les dossiers `features/`, `hooks/`, `services/`, `types/` et les groupes `(account)`, `(admin)`
**ne sont pas créés à vide** : ils apparaîtront avec leur premier contenu réel.

## Séparation des responsabilités

| Couche             | Emplacement                                           | Règle                                                                          |
| ------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------------ |
| Composants visuels | `src/components/**`                                   | Aucune logique métier ; ESLint interdit d'importer `@/server/*` et les secrets |
| Logique métier     | `src/features/<domaine>/` (futur), `src/lib/commerce` | Fonctions pures testées                                                        |
| Accès aux données  | `src/lib/supabase/*`, futurs `features/*/data.ts`     | `server-only` ; RLS fait foi                                                   |
| Code serveur       | `src/server/**`, Server Actions, Route Handlers       | Revalide toujours entrées et autorisations                                     |
| Services externes  | futurs `src/services/<prestataire>`                   | Derrière une interface, désactivés en démo                                     |
| Validation         | Zod (serveur), contraintes SQL (base)                 | Double barrière                                                                |
| Configuration      | `src/config/**`                                       | Validée au démarrage                                                           |

**Aucune logique commerciale sensible ne dépend du navigateur** : prix, totaux, stock,
permissions et restrictions de démonstration sont recalculés/contrôlés côté serveur et en base.

## Modules futurs (architecture cible, à valider)

`features/` : catalog, collections, search, cart, checkout, wishlist, comparison, orders,
inventory, customers, promotions, analytics, support. Chaque module expose
`components/`, `server/` (actions, accès données), `schemas.ts` (Zod), `*.test.ts`.

Routes prévues : `(storefront)` boutique, catalogue, collections, nouveautés, promotions, fiches
produit, recherche, comparateur, favoris, panier, commande, à propos, FAQ, contact, pages légales ;
`(account)` profil, commandes, suivi, favoris, coordonnées, retours, après-vente ;
`(admin)` tableau de bord, produits, catégories, collections, stocks, commandes, clients,
promotions, médias, zones de livraison, garanties, statistiques, marges, rapports, paramètres,
utilisateurs et permissions, journal d'audit — protégé par `requirePermission()` côté serveur.

## Paiements (extensible, non implémenté)

Interface `PaymentProvider` prévue (`createPayment`, `verifyWebhook`, `refund`) avec
implémentations `cash_on_delivery` puis `wave` / `orange_money` **uniquement** après
confirmation des comptes marchands. Aucune fausse intégration. Table `payments` avec
`idempotency_key` unique ; paramètres `payments.*_enabled` à `false`.
