# CIS-TECH — The Next Experience

> ⚠️ **Proposition indépendante et non officielle**, réalisée par **Drifty**.
> Ce projet n'est pas le site de CIS-TECH, n'est pas approuvé par CIS-TECH et ne doit pas être
> présenté comme tel. Toutes les données de démonstration sont fictives.

Plateforme e-commerce destinée à CIS-TECH (accessoires technologiques, Dakar, Sénégal) :
français, franc CFA (XOF), fuseau Africa/Dakar, mobile d'abord.

**État : Phase 0.1 — fondations techniques corrigées après validation conditionnelle.**
Aucune page commerciale n'est encore conçue. Rapports : [`docs/PHASE_0_REPORT.md`](docs/PHASE_0_REPORT.md),
[`docs/PHASE_0_1_REPORT.md`](docs/PHASE_0_1_REPORT.md).

## Prérequis

- Node.js **22.x** (`.nvmrc` : 22.23.5) — `engine-strict` activé
- pnpm **10.28+** (`corepack enable`)
- Python 3.11+ (outillage de marque uniquement) :
  `python3 -m venv .venv-brand && .venv-brand/bin/pip install -r scripts/brand/requirements.txt`
- PostgreSQL 14+ (binaires) pour `pnpm test:db` ; Docker pour `supabase start` (optionnel)

## Installation

```bash
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

- Page d'attente : <http://localhost:3000>
- Laboratoire technique (dev uniquement) : <http://localhost:3000/lab>

## Commandes

| Commande                                     | Rôle                                                      |
| -------------------------------------------- | --------------------------------------------------------- |
| `pnpm dev` / `build` / `start`               | Développement, build, serveur de production               |
| `pnpm lint`                                  | ESLint (0 avertissement toléré)                           |
| `pnpm format` / `format:check`               | Prettier                                                  |
| `pnpm typecheck`                             | TypeScript strict                                         |
| `pnpm test` / `test:watch` / `test:coverage` | Tests unitaires et composants (Vitest)                    |
| `pnpm test:db`                               | Migrations + tests RLS/intégrité sur PostgreSQL éphémère  |
| `pnpm test:e2e` / `test:e2e:ui`              | Playwright (build de production en mode préproduction)    |
| `pnpm secrets:scan`                          | Détection de secrets versionnés                           |
| `pnpm brand:marks`                           | Génère le système de marque vectoriel, favicons et icônes |
| `pnpm brand:verify`                          | Compare les SVG à l'original (rendu Chromium, IoU)        |
| `pnpm brand:build`                           | Régénère les dérivés raster historiques                   |
| `pnpm check`                                 | format:check + lint + typecheck + test + secrets:scan     |

## Configuration

Variables documentées dans [`.env.example`](.env.example) et [`docs/ENVIRONMENTS.md`](docs/ENVIRONMENTS.md),
validées au démarrage (Zod). Une configuration incohérente (ex. paiements réels en démo,
préproduction sans mot de passe, indexation hors production) **bloque le build**.

## Architecture

Monolithe modulaire Next.js 16 (App Router, Server Components) + Supabase (PostgreSQL, RLS,
Auth, Storage). Détails : [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md),
[`docs/TECH_STACK.md`](docs/TECH_STACK.md), [`docs/DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md).

## Mode démonstration

Bandeau non officiel permanent, accès restreint (Basic Auth) en préproduction, `noindex`
partout, commandes/paiements/notifications bloqués **côté serveur**, WhatsApp limité à un numéro
de test, données marquées `is_demo` et purgeables. Voir [`docs/DEMO_MODE.md`](docs/DEMO_MODE.md).

## Tests

Voir [`docs/TESTING.md`](docs/TESTING.md). En local, les projets Playwright dont le navigateur
n'est pas installé sont signalés comme ignorés ; la CI exécute Chromium, Firefox et WebKit.

## Limitations actuelles

- Aucun projet Supabase créé (aucun credential) ; aucun déploiement.
- Logo : reconstruction vectorielle **non officielle** (mesurée sur l'original) ; tout reste
  provisoire jusqu'à validation de CIS-TECH ; une variante source rejetée (hexagone).
- Palette et typographies retenues mais provisoires ; aucune page commerciale.
- Firefox, WebKit et iPhone non exécutés localement ; aucun store de limitation de débit souscrit.
- Règles commerciales inconnues (livraison, retours, garanties…) : [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md).

## Documentation

[Vision](docs/PROJECT_VISION.md) · [Architecture](docs/ARCHITECTURE.md) · [Stack](docs/TECH_STACK.md) ·
[Design system](docs/DESIGN_SYSTEM.md) · [Marque](docs/BRAND_ASSETS.md) · [Inventaire](docs/ASSET_INVENTORY.md) ·
[Base de données](docs/DATABASE_SCHEMA.md) · [Règles métier](docs/BUSINESS_RULES.md) · [Sécurité](docs/SECURITY.md) ·
[Environnements](docs/ENVIRONMENTS.md) · [Démo](docs/DEMO_MODE.md) · [Performance](docs/PERFORMANCE.md) ·
[Accessibilité](docs/ACCESSIBILITY.md) · [SEO](docs/SEO.md) · [Tests](docs/TESTING.md) ·
[Déploiement](docs/DEPLOYMENT.md) · [Feuille de route](docs/ROADMAP.md) · [Décisions](docs/DECISIONS.md)

## Prochaines étapes

Attente du **dossier maître consolidé** (modules CIS Store, Finder, Compare, Control, Stock…)
avant toute évolution du périmètre métier et la phase 1.
