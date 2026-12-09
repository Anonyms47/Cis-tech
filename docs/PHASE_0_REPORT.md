# Rapport de préparation — Phase 0

Projet : **CIS-TECH — The Next Experience** (proposition Drifty, non officielle).
Date : 9 décembre 2026. Périmètre : fondations uniquement. Aucune page commerciale définitive.

> **Mise à jour Phase 0.1 (9 décembre 2026).** La phase 0 a reçu une validation conditionnelle.
> Ce rapport est conservé tel qu'il a été livré, à titre historique. Les corrections, les
> décisions désormais résolues (D-001, D-002, D-004, D-005, D-007, D-009, D-012, D-017) et les
> nouveaux résultats de tests figurent dans [`PHASE_0_1_REPORT.md`](PHASE_0_1_REPORT.md). Points
> de ce rapport **remplacés** : logo uniquement PNG (→ système vectoriel), Inter (→ Manrope),
> CSP avec `unsafe-inline` (→ nonce), D-015 exclusion de `brand/` du Basic Auth (→ annulée),
> limitation de débit non branchée (→ branchée, store distribué prévu), palette provisoire
> noir/blanc (→ palette Connected by Design).

## A. Résumé exécutif

**État général : fondations prêtes, avec des réserves.** Le socle compile, passe le lint, le
contrôle de types, 111 tests unitaires et de composants, 70 assertions SQL, un test de
concurrence sur le stock et 41 tests E2E (Chromium desktop + Android simulé).

Travail réellement accompli :

- Dépôt Next.js 16 / React 19 / TypeScript strict / Tailwind 4, pnpm seul, installations
  reproductibles (`pnpm install --frozen-lockfile`).
- Analyse des 7 fichiers du pack de logos, chaîne de génération reproductible des
  déclinaisons, originaux conservés en lecture seule avec empreintes SHA-256.
- Design tokens, primitives UI, composant `<Logo>` contextuel, système d'animation
  (Motion + CSS) respectant `prefers-reduced-motion`.
- Schéma PostgreSQL / Supabase en 9 migrations, RLS sur toutes les tables, réservation de stock
  atomique, gel des montants de commande, journal d'audit en ajout seul.
- Variables d'environnement validées par Zod avec invariants de sécurité, en-têtes de sécurité,
  CSP, protection Basic Auth de la préproduction, `noindex` hors production, mode démo
  appliqué côté serveur.
- Page technique `/lab`, accessible seulement si `ENABLE_LAB=true` (interdit en production).
- CI GitHub Actions, scanner de secrets local, Dependabot, 20 documents.

**Niveau de préparation** : prêt pour démarrer la phase 1 (conception) après validation
des décisions ouvertes listées en H.

**Principaux risques** :

1. Logos uniquement en PNG, sans source vectorielle ; aucun lockup sans slogan ; 16 px peu lisible.
2. Aucune règle commerciale réelle connue (prix, livraison, retours, garanties).
3. Firefox, WebKit et iPhone simulé non exécutés localement (navigateurs absents).
4. Aucun projet Supabase réel : le schéma est testé sur PostgreSQL 16 avec un stub
   reproduisant `auth`/`storage`, pas sur la pile Supabase.
5. Le job gitleaks de la CI n'a pas pu être vérifié localement.

## B. Environnement

| Outil                | Version          | Remarque                                                 |
| -------------------- | ---------------- | -------------------------------------------------------- |
| OS                   | Ubuntu 24.04     | Conteneur éphémère, sans démon Docker                    |
| Node.js              | 22.23.5          | `.nvmrc`, `engines >=22.12 <23`                          |
| pnpm                 | 10.28.0          | `packageManager`, seul gestionnaire                      |
| Next.js              | 16.5.1           | App Router, Turbopack, `proxy.ts`                        |
| React                | 19.3.1           |                                                          |
| TypeScript           | 6.0.3            | 7.x incompatible avec typescript-eslint (D-006)          |
| Tailwind CSS         | 4.3.5            | `@theme inline` alimenté par `tokens.css`                |
| ESLint               | 9.39.5           | 10.x : plugins non certifiés (D-003)                     |
| Prettier             | 3.10.2           | + plugin Tailwind                                        |
| Vitest               | 5.1.2            | projets `unit` (node) et `components` (jsdom)            |
| Playwright           | 1.63.0           | aligné sur le Chromium préinstallé (D-011)               |
| Supabase JS / SSR    | 2.120.0 / 0.12.7 | nouvelles clés publishable/secret (D-013)                |
| Supabase CLI         | 3.5.0            | devDependency ; pile locale non démarrée (pas de Docker) |
| PostgreSQL (tests)   | 16.15            | instance éphémère pour `pnpm test:db`                    |
| Zod / Motion         | 4.6.7 / 15.0.2   |                                                          |
| lucide-react         | 1.89.0           |                                                          |
| libphonenumber-js    | 1.13.18          | métadonnées « max », côté serveur                        |
| Inter, Space Grotesk | Fontsource 5.3.1 | OFL 1.1, auto-hébergées, provisoires (D-005)             |

Non installés volontairement : GSAP, React Hook Form, Radix UI, analyseur de bundle,
class-variance-authority. Chacun sera ajouté au moment où un besoin réel apparaîtra
(justifications dans `TECH_STACK.md`).

## C. Ressources graphiques

Sources (toutes PNG RGBA, copiées sans modification dans `brand-source/original-pack/`) :

| Fichier                   | Dimensions | Poids  | Transparence                         | Qualité / fidélité                                                                    | Statut                     | Usage prévu                              | Corrections nécessaires                              |
| ------------------------- | ---------- | ------ | ------------------------------------ | ------------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------- | ---------------------------------------------------- |
| `logo-original-site.png`  | 666×1000   | 183 Ko | Fond blanc opaque                    | **Référence.** Basse résolution ; emblème octogonal ; slogan « a portée » sans accent | Référence                  | Comparaison uniquement                   | Obtenir un fichier source vectoriel                  |
| `01-logo-principal-noir`  | 1536×1024  | 950 Ko | Alpha, halo résiduel (α ≤ 15)        | Net, fidèle à l'original ; slogan accentué « à »                                      | **Provisoire exploitable** | Logo fond clair, emblème clair, favicons | Validation client ; nettoyage alpha (fait en dérivé) |
| `02-logo-principal-blanc` | 1536×1024  | 1,2 Mo | Alpha                                | Interprétation « au trait » ; connecteurs fusionnés                                   | Provisoire sous réserve    | Logo fond sombre                         | Aligner figure/fond sur l'original                   |
| `03-embleme-noir`         | 1254×1254  | 503 Ko | Alpha                                | **Hexagone** au lieu de l'octogone : non fidèle                                       | **Rejeté**                 | Aucun                                    | Redessiner en octogone                               |
| `04-embleme-blanc`        | 1254×1254  | 457 Ko | Alpha                                | Octogone au trait, cohérent                                                           | Provisoire sous réserve    | Emblème fond sombre                      | Figure/fond                                          |
| `05-logo-marine-cyan`     | 1536×1024  | 1,1 Mo | Alpha                                | Marine #02173F / cyan #00CBFD ; illisible sur fond sombre                             | Exploration                | Aucun (piste créative)                   | Approbation chromatique                              |
| `06-logo-compact`         | 1122×1402  | 337 Ko | Remplissages blancs opaques internes | Pas réellement compact, grandes marges                                                | Non retenu                 | Aucun                                    | Concevoir un vrai lockup compact                     |

Déclinaisons générées (`pnpm brand:build`, vérifiées visuellement) : logos fond clair /
fond sombre (recadrés, encre #0a0a0a ou blanc pur), emblèmes clair / sombre / badge,
favicons 16, 32 et ICO (16-32-48), Apple Touch 180, PWA 192 / 512, maskable 512 (zone sûre 56 %).
Le détail est dans `BRAND_ASSETS.md`, `ASSET_INVENTORY.md` et `public/brand/manifest.json`.

Limites constatées : le favicon 16 px est peu lisible ; le slogan devient illisible sous
environ 96 px de large, or aucun lockup sans slogan n'existe (D-004). Aucun fichier vectoriel n'a été
produit ni revendiqué (D-001).

## D. Architecture

Monolithe modulaire Next.js (détail dans `ARCHITECTURE.md`) :

```
src/
├── app/            (storefront)/ placeholder · (internal)/lab · api/health · robots · manifest · erreurs
├── components/     ui/ · layout/ · brand/ · commerce/ · shared/ · animations/
├── config/         env.schema / env.server / env.client · locale · site · security-headers
├── lib/            commerce/money · locale/{phone,dates} · security/{basic-auth,rate-limit}
│                   supabase/{client,server,admin} · motion · logger · errors · whatsapp
├── server/         auth/{permissions,require-permission} · demo/{policy,guard}
├── styles/         tokens.css · globals.css · fonts.ts
└── proxy.ts        protection Basic Auth de la préproduction
supabase/           config.jsonc · 9 migrations · seed.sql (données [DÉMO])
tests/              unit · components · db · e2e · support
scripts/            brand · db · security
docs/               20 documents
```

Les dossiers `features/*` (catalogue, panier, commande, etc.) ne sont **pas** créés vides :
leur découpage est documenté dans `ARCHITECTURE.md` et `ROADMAP.md`.

Schéma de données (`DATABASE_SCHEMA.md`) : profils, rôles, permissions, personnel ;
marques, catégories, collections, produits, variantes, images, caractéristiques ; niveaux et
mouvements de stock ; clients, adresses, zones de livraison ; commandes, lignes, historique de
statuts, paiements, livraisons ; promotions, codes, favoris, retours, garanties ; paramètres,
événements analytiques, journal d'audit. Montants en `bigint` XOF via le domaine `amount_xof`,
prix et libellés copiés dans les lignes de commande, réservation de stock par verrouillage de ligne.

## E. Sécurité

Contrôles réellement configurés et testés :

- Validation Zod des variables, avec refus des combinaisons dangereuses (démo + opérations
  réelles, indexation hors production, laboratoire en production, clé secrète dans une
  variable publique).
- `SUPABASE_SECRET_KEY` cantonnée à `src/lib/supabase/admin.ts` (`server-only`) ; import interdit
  dans les composants par ESLint.
- CSP, HSTS (hors développement), `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`,
  `Permissions-Policy`, COOP ; `X-Robots-Tag: noindex` hors production.
- Basic Auth en préproduction avec comparaison à temps constant (vérifié : 401 sans identifiants).
- RLS sur toutes les tables ; aucun client ne peut écrire une commande ni modifier son rôle ;
  fonctions de stock réservées à `service_role` ; journal d'audit non modifiable.
- Mode démo appliqué côté serveur (`requireRealOperation`) ; numéro WhatsApp de CIS-TECH jamais
  renvoyé en démo.
- Logger avec masquage des clés sensibles ; erreurs génériques en production.
- Scanner de secrets local et gitleaks en CI ; `pnpm audit` sans vulnérabilité connue.

Risques résiduels :

- CSP avec `'unsafe-inline'` pour les scripts (D-007).
- La limitation de débit existe en mémoire mais n'est branchée sur aucun endpoint, et il manque un
  store partagé (D-012).
- `brand/` est exclu du Basic Auth pour permettre l'optimisation des images (D-015).
- Aucune protection CSRF spécifique : Next.js vérifie déjà l'origine des Server Actions, et il
  n'existe encore aucun formulaire métier.

À valider par un humain : rôles proposés (D-017), conditions d'utilisation des logos,
politique de conservation des données et choix du fournisseur de limitation de débit.

## F. Résultats des tests

| Contrôle                     | Commande                         | Résultat réel                                                                                                                  | Anomalies rencontrées                                                                                                               | Corrections                                                              | Statut                       |
| ---------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------- |
| Installation                 | `pnpm install --frozen-lockfile` | OK                                                                                                                             | —                                                                                                                                   | —                                                                        | ✅                           |
| Formatage                    | `pnpm format:check`              | Tous les fichiers conformes                                                                                                    | —                                                                                                                                   | —                                                                        | ✅                           |
| Lint                         | `pnpm lint`                      | 0 erreur, 0 avertissement                                                                                                      | —                                                                                                                                   | —                                                                        | ✅                           |
| Types                        | `pnpm typecheck`                 | OK                                                                                                                             | `exactOptionalPropertyTypes` sur `buttonStyles`                                                                                     | Types `                                                                  | undefined` explicites        | ✅  |
| Tests unitaires + composants | `pnpm test`                      | 13 fichiers, 111 tests réussis                                                                                                 | Contraste neutral-400 à 2,94:1                                                                                                      | Couleur corrigée (#8c8c94, 3,34:1)                                       | ✅                           |
| Couverture                   | `pnpm test:coverage`             | 74,6 % lignes, 71,5 % branches (aucun seuil imposé)                                                                            | —                                                                                                                                   | —                                                                        | ℹ️ informatif                |
| Base de données              | `pnpm test:db`                   | 9 migrations + seed OK ; 41 + 29 assertions ; concurrence : 25 réservations sur un stock de 10 donnent 10 acceptées            | Droits anon sur `has_permission`, clé de paramètre, cast numeric→bigint arrondi                                                     | Grants, regex, test sur entrée texte, piège documenté                    | ✅ (stub Supabase)           |
| Secrets                      | `pnpm secrets:scan`              | Aucun secret dans 130 fichiers ; fuite simulée détectée                                                                        | Faux positif sur un fixture                                                                                                         | Fixture raccourci                                                        | ✅                           |
| Contrôle global              | `pnpm check`                     | Code de sortie 0                                                                                                               | —                                                                                                                                   | —                                                                        | ✅                           |
| Build production             | `pnpm build`                     | OK (/, /lab, /api/health, robots, manifest, proxy)                                                                             | `priority` de `next/image` obsolète                                                                                                 | `preload`                                                                | ✅                           |
| Serveur de dev               | `pnpm dev`                       | `/`, `/lab`, `/api/health`, robots, manifest : 200 ; `/nope` : 404 ; CSP et `noindex` présents ; aucune erreur dans le journal | —                                                                                                                                   | —                                                                        | ✅                           |
| E2E                          | `pnpm test:e2e`                  | 41 réussis, 1 ignoré (clavier sur mobile), sur Chromium desktop + Pixel 7                                                      | Requêtes anonymes authentifiées par le contexte ; optimiseur d'images bloqué par le 401 ; annonceur de route ; `aria-label` sur div | `fetch` natif, exclusion de `brand/`, ciblage de `main`, attribut retiré | ⚠️ partiel                   |
| E2E Firefox/WebKit/iPhone    | `pnpm test:e2e`                  | **Non exécutés** : navigateurs non installés dans ce conteneur                                                                 | —                                                                                                                                   | Configurés ; exécutés par la CI                                          | ⏳ non vérifié               |
| Accessibilité automatisée    | axe dans les E2E                 | Aucune violation sur `/` et `/lab`                                                                                             | voir E2E                                                                                                                            | voir E2E                                                                 | ✅ (non suffisant pour WCAG) |
| Audit des dépendances        | `pnpm audit` / `--prod`          | Aucune vulnérabilité connue                                                                                                    | —                                                                                                                                   | —                                                                        | ✅                           |
| Indexation                   | E2E + curl                       | `noindex` en en-tête et en métadonnées, `robots.txt` Disallow                                                                  | —                                                                                                                                   | —                                                                        | ✅                           |
| Responsive                   | Captures 1440 px et Pixel 7      | Rendu correct                                                                                                                  | —                                                                                                                                   | —                                                                        | ✅ (contrôle visuel)         |
| Gitleaks CI                  | job `secrets`                    | **Non vérifié** : téléchargement du binaire refusé par la politique de permissions de l'environnement                          | —                                                                                                                                   | Le tag de l'image reste à confirmer au premier run                       | ⏳ non vérifié               |
| Lighthouse                   | —                                | **Non mesuré** (aucune page commerciale)                                                                                       | —                                                                                                                                   | Procédure dans `PERFORMANCE.md`                                          | ⏳ phase 1                   |
| Pile Supabase locale         | `supabase start`                 | **Impossible** : aucun démon Docker                                                                                            | —                                                                                                                                   | Tests sur PostgreSQL 16 + stub                                           | ⏳ bloqué                    |

## G. Inventaire des fichiers

- **Créés** : tout le dépôt (environnement initialement vide, aucun dépôt Git préexistant),
  soit environ 135 fichiers suivis : configuration racine, `src/`, `supabase/`, `tests/`,
  `scripts/`, `.github/`, `docs/`, `README.md`, `CLAUDE.md`.
- **Générés automatiquement** : `public/brand/**`, `src/components/brand/brand-assets.generated.ts`
  (`pnpm brand:build`), `supabase/config.jsonc` (`supabase init`, puis durci),
  `AGENTS.md` (écrit par `next dev`, conservé tel quel), `pnpm-lock.yaml`.
- **Conservés sans modification** : les 7 PNG du ZIP, copiés dans `brand-source/original-pack/`
  en lecture seule et vérifiés par `SHA256SUMS` à chaque génération et dans les tests.
- **À valider** : toutes les déclinaisons de logo (statut provisoire), `tokens.css` (valeurs
  provisoires), polices, rôles et permissions, `seed.sql` (données fictives), règles de
  `BUSINESS_RULES.md` marquées « inconnu ».

## H. Décisions

Décisions prises (détail, alternatives et justifications dans `DECISIONS.md`) : D-003 ESLint 9,
D-006 TypeScript 6, D-008 favicons sur badge, D-010 pnpm, D-011 Playwright 1.63, D-013 nouvelles
clés Supabase, D-014 permissions en base, D-015 exclusion de `brand/` du Basic Auth,
D-016 libphonenumber.

Décisions ouvertes à la date de ce rapport (**toutes arbitrées depuis**, voir Phase 0.1) :

| ID    | Sujet                                                               |
| ----- | ------------------------------------------------------------------- |
| D-001 | Vectorisation du logo, ou obtention de la source auprès de CIS-TECH |
| D-002 | Slogan « à portée » (accentué) ou « a portée » (original)           |
| D-004 | Lockup horizontal / sans slogan pour l'en-tête                      |
| D-005 | Typographies définitives                                            |
| D-007 | CSP à nonce si le coût du rendu dynamique est accepté               |
| D-009 | Radix UI pour les primitives complexes                              |
| D-012 | Store de limitation de débit                                        |
| D-017 | Rôles et permissions de l'équipe                                    |
| —     | Piste marine / cyan (05) : simple exploration ou palette d'accent   |

## I. Blocages

- **Informations manquantes** : catalogue réel, prix, stocks, zones et tarifs de livraison,
  seuil de livraison gratuite, politique de retours et de garanties, mentions légales,
  numéro WhatsApp officiel (jamais utilisé en démo), horaires.
- **Credentials nécessaires** : projet Supabase (URL, clé publishable, clé secrète) ; identifiants
  Basic Auth de préproduction ; comptes marchands Wave / Orange Money (non intégrés, aucune fausse intégration).
- **Autorisations nécessaires** : création de services externes (Supabase, Vercel), tout
  déploiement, même privé ; usage public des logos ; push vers un dépôt GitHub (aucun dépôt distant configuré).
- **Ressources graphiques manquantes** : fichier vectoriel, lockup horizontal sans slogan,
  emblème noir octogonal corrigé, charte couleur officielle, photos produits et lifestyle.
- **Services non configurés** : Supabase, Vercel, stockage des médias, analytics, notifications,
  limitation de débit partagée.

## J. Préparation de la phase 1

Éléments prêts :

- Tokens, typographies provisoires, primitives (Button, IconButton, Input, Badge, Skeleton,
  Container, Section), `<Logo>`, `<Price>`, bannière démo, lien d'évitement.
- Presets d'animation, `MotionProvider` et `Reveal`.
- Laboratoire `/lab` pour itérer sur le design system.
- Utilitaires XOF, téléphones +221 et dates Dakar.
- Garde-fous démo et permissions côté serveur, schéma et RLS testés.
- Graine de démonstration, harnais de tests à quatre niveaux, CI.

À faire au début de la phase 1, après vos arbitrages : décisions ouvertes (H), choix de la
direction artistique, installation de Radix UI et de React Hook Form au premier besoin réel,
création d'un projet Supabase (avec votre autorisation), puis conception de la page d'accueil.
**La phase 1 n'est pas commencée.**
