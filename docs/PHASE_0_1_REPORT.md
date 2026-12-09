# Rapport complémentaire — Phase 0.1

Projet : **CIS-TECH — The Next Experience** (proposition Drifty, **non officielle**).
Date : 9 décembre 2026. Objet : corrections demandées par la validation conditionnelle de la
phase 0. Complète [`PHASE_0_REPORT.md`](PHASE_0_REPORT.md), qui reste valable sauf sur les points
indiqués en tête de ce document.

Rien n'a été déployé. Le site officiel de CIS-TECH n'a pas été touché, aucun numéro de CIS-TECH
n'a été contacté, aucun service payant n'a été créé. La conception de la boutique n'est pas
commencée.

## 1. Synthèse

| Exigence                    | État                                                                                                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------- |
| Travail existant préservé   | ✅ Dépôt non réinitialisé, 9 migrations inchangées, originaux intacts (SHA-256 vérifiés), tests conservés |
| Arbitrages D-001 → D-017    | ✅ Appliqués (voir §3)                                                                                    |
| Direction artistique        | ✅ Palette, concept et signature intégrés aux tokens et à la configuration ; 6 déclinaisons de marque     |
| Contrastes WCAG 2.2 AA      | ✅ 124 vérifications en contexte clair et sombre                                                          |
| Sécurité                    | ✅ CSP à nonce, Basic Auth sur tous les chemins, optimiseur restreint, limitation de débit branchée       |
| Base de données             | ✅ Migrations conservées ; liste des vérifications Supabase réelles documentée (non exécutables ici)      |
| Tests                       | ✅ Tous les contrôles disponibles exécutés ; ⏳ Firefox, WebKit, iPhone, Supabase réel, gitleaks bloqués  |
| Futurs modules (CIS Store…) | Non implémentés, aucun dossier vide créé ; en attente du dossier maître                                   |

## 2. Corrections réellement effectuées

### Marque (D-001, D-002, D-004)

- **Reconstruction vectorielle** de l'emblème : octogone **régulier** sommet en haut, proportions
  ajustées par optimisation sur l'emblème du logo original, arrondies sur une grille (R = 100).
- **Wordmark** : contours de Montserrat SemiBold (OFL), police la plus proche des lettres de
  l'original parmi 12 candidates ; lettres placées aux positions mesurées.
- **Slogan** des nouvelles compositions : « La Technologie à portée de main » (Manrope Medium).
  Le logo original est conservé intact, avec sa graphie.
- **Six déclinaisons dérivées d'une seule géométrie** : Full Signature, Horizontal Lockup
  (emblème à gauche, wordmark à droite, sans slogan), Compact Signature, Brand Symbol, Micro Mark,
  Motion Mark (parties nommées, prêtes à animer, aucune animation développée).
- Favicons (SVG adaptatif clair/sombre, 16, 32, ICO) et icônes d'application (180, 192, 512,
  maskable) **régénérés depuis les vecteurs** ; ils remplacent les dérivés raster de la phase 0.
- `<Logo>` réécrit : SVG inline, couleur héritée (`currentColor`), contextes en-tête desktop /
  mobile / compact, pied de page, chargement ; bascule automatique sur le Micro Mark à ≤ 32 px.
- Toutes les ressources portent le statut **provisoire** ; le composant refuse tout autre statut.

### Direction artistique et accessibilité

- Palette Connected by Design dans `tokens.css` ; teintes dérivées ajoutées **uniquement** pour
  tenir les contrastes (Signal Blue renforcé `#1D4ED8`, Signal Blue clair `#6B9BF5`, échelle de
  neutres). Contexte sombre complet (`data-surface="dark"`).
- Manrope remplace Inter (interface) ; Space Grotesk conservé (titres) ; IBM Plex Mono non
  installée (aucun usage réel encore).
- Test de contraste réécrit : chaque rôle de texte sur chaque fond, dans les deux contextes.
  Le cas de la phase 0 (3,34:1) est désormais impossible pour un texte : la bordure forte (n500,
  3,92:1) n'est autorisée qu'en composant ; les textes atténués sont à 5,55:1 au minimum.

### Sécurité (D-007, D-012, D-015, D-017)

- **CSP à nonce** par requête, `'strict-dynamic'`, plus aucun `'unsafe-inline'` pour les scripts.
- **Basic Auth sur tous les chemins** en préproduction (pages, API, `_next/static`, `brand/`,
  favicons, optimiseur d'images) : D-015 annulée.
- **Optimiseur d'images** limité à `/images/**`, aucune source distante.
- **`/api/health`** réduit à `{status:"ok"}` en production.
- **Limitation de débit distribuée** : client Redis REST sans dépendance, clé d'IP
  pseudonymisée, politique de panne par règle, branchée sur l'action du laboratoire ; store
  obligatoire en production et avec opérations réelles. Aucun service souscrit.
- **RBAC** (D-017) : confirmé tel que conçu en phase 0 (18 permissions, vérification serveur
  `requirePermission()` + RLS en base) ; 5 rôles proposés, à valider par CIS-TECH.
- `DEMO_WHATSAPP_NUMBER` validé au format E.164 ; scanner de secrets étendu au jeton Redis.

## 3. Décisions désormais résolues

| ID    | Résolution                                                                              |
| ----- | --------------------------------------------------------------------------------------- |
| D-001 | Reproduction SVG réalisée et mesurée ; **non officielle**                               |
| D-002 | « à portée » dans les nouvelles compositions ; original intact                          |
| D-004 | Horizontal Lockup sans slogan créé                                                      |
| D-005 | Space Grotesk (titres), Manrope (interface), IBM Plex Mono facultative                  |
| D-007 | CSP à nonce adoptée après mesure (§5)                                                   |
| D-009 | Radix uniquement si valeur fonctionnelle et accessible réelle ; non installé à ce stade |
| D-012 | Store Redis REST distribué ; fournisseur à choisir (aucune dépense engagée)             |
| D-015 | Annulée : plus aucune exclusion de la Basic Auth                                        |
| D-017 | RBAC à permissions granulaires, vérifiées côté serveur et en base                       |
| —     | Marine / cyan : exploration uniquement                                                  |

Nouvelles décisions documentées : D-018 (wordmark Montserrat), D-019 (slogan Manrope), D-020
(palette), D-021 (logo en SVG inline), D-022 (toutes les pages dynamiques), D-023 (IP
pseudonymisée, confiance dans `x-forwarded-for`), D-024 (icônes d'application), D-025 (outillage
Python figé). Détails, alternatives et justifications : [`DECISIONS.md`](DECISIONS.md).

## 4. Ressources graphiques créées ou corrigées

| Ressource                         | Fichier(s)                                                | Statut     |
| --------------------------------- | --------------------------------------------------------- | ---------- |
| Full Signature (Obsidian / blanc) | `public/brand/marks/full-signature-*.svg`                 | Provisoire |
| Horizontal Lockup                 | `public/brand/marks/horizontal-lockup-*.svg`              | Provisoire |
| Compact Signature                 | `public/brand/marks/compact-signature-*.svg`              | Provisoire |
| Brand Symbol                      | `public/brand/marks/brand-symbol-*.svg`                   | Provisoire |
| Micro Mark                        | `public/brand/marks/micro-mark-*.svg`                     | Provisoire |
| Motion Mark                       | `public/brand/marks/motion-mark.svg`                      | Provisoire |
| Favicons                          | `public/brand/favicons/favicon.svg`, `-16`, `-32`, `.ico` | Régénérés  |
| Icônes d'application              | `public/brand/app-icons/*` (180, 192, 512, maskable)      | Régénérées |
| Superpositions de contrôle        | `docs/brand/verification/*.png`, `results.json`           | Preuves    |

Comparaison au logo de référence (rendu Chromium, IoU = recouvrement pixel à pixel) :

| Comparaison                                | IoU   |
| ------------------------------------------ | ----- |
| Brand Symbol / emblème original            | 0,885 |
| Brand Symbol / variante 01                 | 0,845 |
| Full Signature hors slogan / logo original | 0,722 |
| Full Signature hors slogan / variante 01   | 0,749 |

L'emblème est très proche ; les écarts de la composition complète viennent des imprécisions de
placement de l'original et des lettres irrégulières de la variante générée, que la reconstruction
régularise. **Une validation visuelle par CIS-TECH reste indispensable.** Détails :
[`BRAND_ASSETS.md`](BRAND_ASSETS.md).

## 5. Tests réellement exécutés

| Contrôle                     | Commande                           | Résultat réel                                                                                             | Statut       |
| ---------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------ |
| Formatage                    | `pnpm format:check`                | Conforme                                                                                                  | ✅           |
| Lint                         | `pnpm lint`                        | 0 erreur, 0 avertissement                                                                                 | ✅           |
| Types                        | `pnpm typecheck`                   | OK                                                                                                        | ✅           |
| Unitaires + composants       | `pnpm test`                        | 14 fichiers, **226 tests** réussis (111 en phase 0)                                                       | ✅           |
| Couverture                   | `pnpm test:coverage`               | 70,95 % lignes, 70,95 % branches, 69,76 % fonctions (aucun seuil imposé)                                  | ✅ mesurée   |
| Contrastes                   | inclus dans `pnpm test`            | 124 vérifications en contexte ; mutation volontaire détectée                                              | ✅           |
| SQL / RLS / intégrité        | `pnpm test:db`                     | 9 migrations + seed ; 41 + 29 assertions                                                                  | ✅ (stub)    |
| Concurrence                  | `pnpm test:db`                     | 25 réservations sur un stock de 10 : 10 acceptées, réservé = 10                                           | ✅ (stub)    |
| Secrets                      | `pnpm secrets:scan`                | Aucun secret dans 154 fichiers                                                                            | ✅           |
| Contrôle global              | `pnpm check`                       | Code de sortie 0                                                                                          | ✅           |
| Audit des dépendances        | `pnpm audit`, `pnpm audit --prod`  | Aucune vulnérabilité connue                                                                               | ✅           |
| Build de production          | `pnpm build`                       | OK ; pages dynamiques (nonce), manifeste et robots statiques                                              | ✅           |
| E2E Chromium + Android       | `pnpm test:e2e`                    | **52 réussis**, 2 ignorés par conception (clavier sur mobile ; limitation de débit testée une seule fois) | ✅           |
| Accessibilité automatisée    | axe dans les E2E                   | Aucune violation sur `/` et `/lab`, desktop et mobile                                                     | ✅           |
| CSP à nonce                  | E2E + curl                         | Nonce sur les 15 scripts, différent à chaque requête, aucune violation en console                         | ✅           |
| Restriction de préproduction | E2E + curl                         | 401 anonyme sur page, API, JS de build, SVG de marque, favicon, optimiseur                                | ✅           |
| Limitation de débit          | unitaires + E2E                    | Refus après 20 requêtes/min ; comportement en panne du store testé                                        | ✅           |
| Marques vectorielles         | `pnpm brand:marks`, `brand:verify` | Génération reproductible octet pour octet ; IoU ci-dessus                                                 | ✅           |
| E2E Firefox, WebKit, iPhone  | `pnpm test:e2e`                    | **Non exécutés** (voir §7)                                                                                | ⏳ bloqué    |
| Supabase réel                | —                                  | **Non exécuté** (voir §7)                                                                                 | ⏳ bloqué    |
| Gitleaks (CI)                | job `secrets`                      | **Non exécuté** localement (voir §7)                                                                      | ⏳ bloqué    |
| Lighthouse                   | —                                  | Non mesuré : aucune page commerciale                                                                      | — hors phase |

### Mesure de l'impact de la CSP à nonce

Build de production local, 200 requêtes séquentielles, médiane du temps de première réponse :
`/` passe de 3,0–3,3 ms (statique) à 5,3–5,6 ms (dynamique) ; `/lab`, déjà dynamique, reste à
9,4–11,2 ms. Le surcoût (≈ 2 ms en local) est jugé acceptable au regard de la suppression de
`'unsafe-inline'`. À remesurer sur l'hébergement réel.

## 6. Risques résiduels

1. Reconstruction vectorielle **non validée** par CIS-TECH ; usage public du logo non autorisé.
2. `style-src 'unsafe-inline'` conservé (styles injectés par Next et Motion).
3. Bucket `product-media` public : contourne la Basic Auth dès qu'un projet Supabase existera.
4. Clé de limitation de débit fondée sur `x-forwarded-for` : fiable seulement derrière un proxy
   de confiance (Vercel).
5. Aucun store de limitation de débit souscrit : en préproduction, limitation locale à l'instance.
6. Base testée sur PostgreSQL 16 avec un stub, pas sur Supabase (PostgreSQL 17).
7. Trois configurations de navigateur jamais exécutées.
8. ESLint 9 hors support (outil de développement).
9. Règles commerciales toujours inconnues (prix, livraison, retours, garanties).

## 7. Blocages externes

| Nature        | Blocage                                                                                                   | Effet                                                             |
| ------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Docker        | Aucun démon Docker dans l'environnement                                                                   | `supabase start` impossible ; tests sur PostgreSQL + stub         |
| Navigateurs   | Firefox et WebKit absents ; leur installation (`playwright install`) est interdite dans cet environnement | Firefox, WebKit, iPhone non exécutés ; prévus dans la CI          |
| Permissions   | Téléchargement du binaire gitleaks refusé                                                                 | Job CI non vérifié localement ; scanner maison actif              |
| Credentials   | Aucun projet Supabase, aucun store Redis, aucun compte Vercel                                             | Authentification, RLS, stockage et sauvegardes réels non vérifiés |
| Dépôt distant | Aucun dépôt GitHub configuré                                                                              | Commit local uniquement ; CI jamais exécutée                      |
| Autorisations | Validation de la marque, usage public des logos, tout déploiement                                         | Tout reste provisoire et privé                                    |
| Contenu       | Catalogue, prix, stocks, livraison, retours, garanties, mentions légales, photos                          | Aucune donnée réelle ; rien n'est inventé                         |

La liste précise des vérifications à rejouer sur une vraie pile Supabase (authentification, RLS,
permissions, stockage, transactions, concurrence, réservations, libérations, sauvegarde et
restauration) est dans [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md).

## 8. Fichiers

- **Créés** : `scripts/brand/build_brand_marks.py`, `verify-marks.mjs`, `requirements.txt` ;
  `brand-source/fonts/` (Montserrat 600 + licence OFL) ; `public/brand/marks/*.svg` (11 : 5 déclinaisons en Obsidian et blanc + Motion Mark) et `manifest.json` ;
  `public/brand/favicons/favicon.svg` ; `src/components/brand/brand-marks.generated.ts` ;
  `src/server/security/rate-limit.ts` ; `tests/components/logo.test.tsx` ;
  `docs/brand/verification/` ; ce rapport.
- **Modifiés (code)** : `src/proxy.ts`, `src/config/{security-headers,env.schema,site}.ts`,
  `src/lib/security/rate-limit.ts`, `src/components/brand/logo.tsx`, `src/styles/{tokens.css,globals.css,fonts.ts}`,
  `src/app/layout.tsx`, `src/app/(storefront)/page.tsx`, `src/app/(internal)/lab/{page,actions}.ts(x)`,
  `src/app/api/health/route.ts`, `next.config.ts`, `package.json`, `pnpm-lock.yaml`,
  `.env.example`, `.gitignore`, `.prettierignore`, `eslint.config.mjs`,
  `scripts/brand/build_brand_assets.py`, `scripts/security/scan-secrets.mjs`.
- **Régénérés** : favicons, icônes d'application, `public/brand/manifest.json`,
  `brand-assets.generated.ts`.
- **Modifiés (tests)** : contrastes, marques, en-têtes, environnement, mode démo, limitation de
  débit, composants, E2E d'accès et de socle.
- **Modifiés (documentation)** : `DECISIONS`, `BRAND_ASSETS`, `DESIGN_SYSTEM`, `SECURITY`,
  `PHASE_0_REPORT`, `ASSET_INVENTORY`, `TECH_STACK`, `ENVIRONMENTS`, `DEMO_MODE`,
  `DATABASE_SCHEMA`, `TESTING`, `ARCHITECTURE`, `ROADMAP`, `README`, `CLAUDE.md`.
- **Conservés sans modification** : les 9 migrations, `seed.sql`, les 7 PNG originaux.
- **Dépendances** : `@fontsource-variable/manrope` ajoutée ; `@fontsource-variable/inter`
  retirée. Aucune autre dépendance JavaScript ajoutée.

## 9. Recommandations pour le développement

1. Soumettre à CIS-TECH une planche des six déclinaisons et des superpositions de contrôle
   avant tout usage public ; demander le fichier source officiel s'il existe.
2. Créer, avec votre autorisation, un projet Supabase de démonstration (offre gratuite) et
   rejouer la liste de vérifications ; décider alors si le bucket média doit être privé.
3. Pousser le dépôt sur GitHub (privé) pour faire tourner la CI complète : Firefox, WebKit,
   iPhone et gitleaks.
4. Choisir un fournisseur Redis REST (offre gratuite suffisante en démonstration) au moment du
   premier formulaire public.
5. Appliquer à chaque nouvelle action serveur le quatuor validation Zod, permission, garde
   démo, limitation de débit (règle inscrite dans `CLAUDE.md`).
6. Structurer les futurs modules (CIS Store, Stock, Control…) comme des dossiers de
   `src/features/` à réception du dossier maître, sans les préfigurer d'ici là.

**En attente du dossier maître consolidé. Aucune conception de la boutique n'est commencée.**
