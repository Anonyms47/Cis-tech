# Pile technique

Versions **réellement installées** (verrouillées par `pnpm-lock.yaml`, `save-exact`).
Environnement de vérification : Ubuntu 24.04, Node.js 22.23.5, pnpm 10.28.0.

| Domaine                   | Outil                                                                          | Version                                   | Justification                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------- | --------------------------------------------------------------------------------------------- |
| Framework                 | Next.js (App Router, Turbopack)                                                | 16.5.1                                    | Server Components, rendu statique/ISR, optimisation images, proxy                             |
| UI                        | React / React DOM                                                              | 19.3.1                                    | Requis par Next 16                                                                            |
| Langage                   | TypeScript (strict + `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) | 6.0.3                                     | **TS 7 écarté** : `typescript-eslint` et `eslint-config-next` exigent `<6.1.0`                |
| Styles                    | Tailwind CSS + @tailwindcss/postcss                                            | 4.3.5                                     | Tokens CSS natifs via `@theme`, aucun JS d'exécution                                          |
| Données / Auth / Stockage | @supabase/supabase-js, @supabase/ssr                                           | 2.120.0 / 0.12.7                          | Postgres managé, RLS, auth par cookies (SSR)                                                  |
| CLI Supabase              | supabase                                                                       | 3.5.0                                     | Configuration locale, migrations, génération de types                                         |
| Validation                | Zod                                                                            | 4.6.7                                     | Environnement, entrées serveur                                                                |
| Animations                | Motion                                                                         | 15.0.2                                    | Déclaratif, `LazyMotion` + `domAnimation` (JS réduit)                                         |
| Icônes                    | lucide-react                                                                   | 1.89.0                                    | Import par icône (tree-shaking)                                                               |
| Téléphones                | libphonenumber-js                                                              | 1.13.18                                   | Plan de numérotation +221 maintenu (pas de préfixes codés en dur)                             |
| Classes                   | clsx + tailwind-merge                                                          | 2.1.1 / 3.7.3                             | Composition sûre des classes                                                                  |
| Polices                   | @fontsource-variable/manrope, /space-grotesk                                   | 5.3.2 / 5.3.1                             | Auto-hébergées, OFL 1.1 ; Manrope remplace Inter (D-005, Phase 0.1)                           |
| Tests unitaires           | Vitest (+ coverage v8), Vite, @vitejs/plugin-react                             | 5.1.2 / 8.4.2 / 6.3.1                     | Rapide, ESM natif                                                                             |
| Tests composants          | Testing Library (react, dom, jest-dom, user-event), jsdom                      | 16.3.3 / 10.4.2 / 8.0.0 / 14.6.14, 31.0.1 | Tests orientés utilisateur                                                                    |
| E2E                       | @playwright/test                                                               | **1.63.0**                                | Aligné sur le Chromium préinstallé de l'environnement ; 1.65 disponible (à monter avec la CI) |
| Accessibilité auto.       | @axe-core/playwright                                                           | 4.14.1                                    | Contrôles WCAG 2.2 AA dans les E2E                                                            |
| Lint                      | ESLint + eslint-config-next                                                    | **9.39.5** / 16.5.1                       | Voir ci-dessous                                                                               |
| Format                    | Prettier + prettier-plugin-tailwindcss                                         | 3.10.2 / 0.8.1                            | Ordre de classes déterministe                                                                 |
| CI                        | GitHub Actions                                                                 | —                                         | Qualité, BDD, build, E2E multi-navigateurs, gitleaks                                          |
| Hébergement visé          | Vercel                                                                         | —                                         | **Non configuré** (aucun déploiement sans autorisation)                                       |

## Choix et écarts documentés

- **ESLint 9 plutôt que 10.** ESLint 10 a été testé : les règles se déclenchent, mais
  `eslint-plugin-react`, `eslint-plugin-jsx-a11y` et `eslint-plugin-import` (dépendances
  d'`eslint-config-next`) ne déclarent pas ESLint 10. ESLint 9 est marqué « non supporté »
  par ses mainteneurs : risque limité (outil de développement, non livré). Migration dès que
  les plugins certifient ESLint 10 (D-003).
- **Dépendances volontairement NON installées en phase 0** : GSAP (aucune séquence complexe
  ne le justifie encore), React Hook Form + resolvers (aucun formulaire complexe),
  Radix UI (Dialog, Drawer, Tabs, Tooltip, Select : décision D-009 en phase 1),
  `@next/bundle-analyzer` (webpack uniquement ; Next 16 fournit `next experimental-analyze`).
- **Un seul gestionnaire de paquets : pnpm** (`packageManager`, `engine-strict`,
  `--frozen-lockfile` en CI). Scripts d'installation bloqués sauf `supabase` (`pnpm-workspace.yaml`).
- Python 3, outillage de marque uniquement (jamais livré) : environnement isolé `.venv-brand`,
  versions figées dans `scripts/brand/requirements.txt` (numpy 2.5.5, pillow 13.0.0, fonttools
  4.69.1, brotli 1.2.1, uharfbuzz 0.57.0) : contours de police, mise en forme du slogan,
  génération des SVG et icônes (D-025).
- Limitation de débit distribuée : **aucune dépendance** ajoutée ; client REST écrit sur `fetch`.

## Ajouts — exécution du dossier maître

| Dépendance                         | Version | Rôle                                               | Justification                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------- | ------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `postgres`                         | 3.4.10  | Pilote PostgreSQL serveur (D-026)                  | Aucune dépendance transitive ; transactions avec `set local role` + claims JWT pour appliquer la RLS ; compatible pooler Supabase en mode transaction (`prepare: false`). Branche 3 mature ; versions publiées depuis moins de 7 jours écartées par prudence (chaîne d'approvisionnement).                                                    |
| `pdfkit` (+ `@types/pdfkit`, dév.) | 0.21.0  | Documents PDF de commande (D-048)                  | Maintenu (version de novembre 2026), MIT ; dépendances fontkit, linebreak, png-js, fflate, @noble. Rendu serveur uniquement (`serverExternalPackages`), polices de marque embarquées et sous-ensemblées, tracés vectoriels SVG pour le logo. pdf-lib écarté (abandonné depuis 2022). Audit `pnpm audit --prod` : aucune vulnérabilité connue. |
| `read-excel-file`                  | 9.3.25  | Lecture des classeurs XLSX importés (D-051)        | MIT, maintenu ; lecture seule de la première feuille, contenu passé en mémoire (jamais un chemin). Nombres lus tels qu'écrits (`parseNumber`), donc aucun flottant. Préféré à SheetJS (paquet npm figé à une version vulnérable) et à exceljs (lourd). Audit `pnpm audit --prod` : aucune vulnérabilité connue.                               |
| `fflate`                           | 0.8.4   | Inspection des archives XLSX avant lecture (D-051) | MIT, sans dépendance, déjà présent via pdfkit ; utilisé pour lire l'index de l'archive **sans rien décompresser** (taille totale annoncée, présence de `xl/workbook.xml`) : protection contre les bombes de décompression.                                                                                                                    |
| `sharp`                            | 0.35.6  | Contrôle et réencodage des photos produits (D-055) | Apache-2.0, maintenu ; déjà installé par Next.js (même version), déclaré en dépendance directe car utilisé explicitement. Décodage limité à 40 mégapixels, sortie WebP sans métadonnées. Audit `pnpm audit --prod` : aucune vulnérabilité connue.                                                                                             |
