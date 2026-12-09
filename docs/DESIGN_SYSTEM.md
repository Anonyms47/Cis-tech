# Design system — fondations (provisoires)

Concept créatif : **Connected by Design**. Signature commerciale : **« La Tech, à ton rythme »**.
Direction **hybride** : sections éditoriales sombres (Obsidian / Carbon) et interfaces commerciales
claires (blanc / Ice Silver). La géométrie octogonale du logo est le motif structurant.
La piste marine/cyan (variante 05) reste une **exploration** : aucun token ne l'utilise.
Toutes les valeurs restent **provisoires jusqu'à validation par CIS-TECH**.

## Palette (Phase 0.1, D-020)

| Nom         | Valeur    | Rôle autorisé                                                                                        |
| ----------- | --------- | ---------------------------------------------------------------------------------------------------- |
| Obsidian    | `#08090B` | Texte principal sur clair ; fond des sections sombres ; couleur du logo sur clair                    |
| Carbon      | `#14161A` | Surfaces sur fond sombre                                                                             |
| Pure White  | `#FFFFFF` | Fond commercial ; texte et logo sur sombre                                                           |
| Ice Silver  | `#F3F5F7` | Fond secondaire clair                                                                                |
| Titanium    | `#969DA8` | Texte secondaire **sur sombre uniquement** (2,73:1 sur blanc : interdit comme texte clair) ; décor   |
| Signal Blue | `#2563EB` | Accent, liens, focus, bouton principal **sur clair** (3,85:1 sur Obsidian : jamais texte sur sombre) |

Teintes dérivées (ajoutées pour atteindre les contrastes, non choisies arbitrairement) :
`--brand-signal-blue-strong #1D4ED8` (survol, information), `--brand-signal-blue-light #6B9BF5`
(accent sur sombre), et une échelle de neutres interpolée entre Ice Silver, Titanium et Carbon
(`--neutral-100 #E6E9ED` … `--neutral-800 #2A2E35`).

## Tokens (`src/styles/tokens.css`)

Deux niveaux : **primitives** (`--brand-*`, `--neutral-*`, `--feedback-*`) et **sémantiques**
(`--color-background`, `--color-text`, `--color-accent`, `--color-link`…), seules utilisées par
les composants et exposées à Tailwind. Basculement par section : `data-surface="dark"`
(redéfinit tous les tokens sémantiques, `color-scheme: dark`).

Catégories couvertes : marque, fonds, surfaces, texte, bordures, interactif, accent, lien,
succès, erreur, avertissement, information, désactivé, typographies, tailles (échelle fluide
`clamp`), graisses, interlignages, espacements (grille 4 px), rayons, ombres, z-index (échelle
fermée), durées, courbes, breakpoints (375 / 640 / 768 / 1024 / 1280 / 1536), largeurs maximales,
marges de sécurité (`env(safe-area-inset-*)`), cible tactile 44 px.

## Contrastes en contexte (WCAG 2.2 AA)

Le constat de Phase 0 (bordure de champ à 3,34:1, acceptable pour un composant mais pas pour du
texte) a conduit à **tester chaque token dans son contexte réel**, et non plus des paires isolées.
`tests/unit/design-tokens.test.ts` résout les `var()` du fichier de tokens pour le contexte clair
(`:root`) **et** le contexte sombre (`data-surface="dark"`), puis vérifie :

- chaque rôle de **texte** (texte, atténué, discret, lien, succès, erreur, avertissement,
  information, désactivé*) sur **chaque fond** du contexte (fond, surface, surface relevée,
  fond atténué) : **≥ 4,5:1** ;
- chaque rôle de **composant** (bordure forte de champ, focus, accent) sur chaque fond : **≥ 3:1** ;
- les paires composant (texte sur accent, texte sur fonds de retour d'état) : **≥ 4,5:1** ;
- Titanium n'est jamais un texte du contexte clair ; Signal Blue jamais un texte du contexte sombre ;
- la palette exacte (aucune dérive silencieuse).

\* Le texte désactivé est exempté par WCAG ; il est néanmoins maintenu ≥ 4,5:1 (n600) en clair.

124 vérifications ; une mutation volontaire (Titanium comme texte discret) fait échouer le test.

| Paire (extraits)                       | Ratio |
| -------------------------------------- | ----- |
| Obsidian / blanc                       | 19,92 |
| Texte atténué n700 / blanc             | 9,22  |
| Texte discret n600 / Ice Silver        | 5,55  |
| Signal Blue / Ice Silver (lien)        | 4,73  |
| Bordure forte n500 / blanc (composant) | 3,92  |
| Texte atténué n300 / Carbon            | 9,48  |
| Titanium / Carbon (discret sombre)     | 6,63  |
| Signal Blue clair / Carbon (lien)      | 6,58  |

## Typographies (D-005, résolu en Phase 0.1)

| Rôle                        | Police                   | Licence     | Raison                                                                             |
| --------------------------- | ------------------------ | ----------- | ---------------------------------------------------------------------------------- |
| Titres                      | Space Grotesk (variable) | SIL OFL 1.1 | Grotesque géométrique à caractère technique, en écho au lettrage du logo           |
| Interface et texte          | Manrope (variable)       | SIL OFL 1.1 | Lisible aux petites tailles, formes ouvertes, chiffres tabulaires ; remplace Inter |
| Données techniques (option) | IBM Plex Mono            | SIL OFL 1.1 | **Non installée** : à ajouter seulement quand un usage réel le justifie            |
| Wordmark du logo            | Montserrat SemiBold      | SIL OFL 1.1 | **Contours vectoriels uniquement** (pas chargée comme police web)                  |

Auto-hébergées (Fontsource → `next/font/local`), sous-ensemble latin (é, à, ç, œ, U+202F),
`display: swap`, police de repli ajustée (CLS).

## Composants

Implémentés (socle) : `Button`/`ButtonLink`, `IconButton` (libellé obligatoire), `Input`
(libellé, aide, erreur accessibles), `Badge`, `Skeleton`, `Container`, `Section`, `Logo`,
`Price` (provisoire), `DemoBanner`, `SkipLink`, `Reveal`, `MotionProvider`.

Prévus en phase 1. Radix UI (D-009) **uniquement** lorsqu'une primitive apporte une valeur
fonctionnelle et accessible réelle (Dialog, Drawer, Select, Tooltip, Tabs, Accordion, Toast) ;
les composants simples restent en HTML natif :
Select, Checkbox, Radio, Switch, Tooltip, Dialog, Drawer, Accordion, Tabs, Toast, ProductCard,
StockIndicator, QuantitySelector, EmptyState, ErrorState.

## Animations (`src/lib/motion`, `src/components/animations`)

- Durées et courbes **centralisées** et synchronisées CSS ↔ JS (test automatique).
- **CSS** pour les transitions simples ; **Motion** (`LazyMotion` + `domAnimation`, mode `strict`)
  pour le déclaratif ; **GSAP** seulement pour des séquences complexes justifiées (non installé).
- N'animer que `opacity`/`transform` ; distances ≤ 24 px ; `whileInView` avec `once`.
- `prefers-reduced-motion` : neutralisation globale CSS + `MotionConfig reducedMotion="user"`
  - composants qui affichent directement le contenu (test E2E dédié).
- Appareils modestes : éviter les animations continues, `will-change` ponctuel, pas d'écouteurs
  `scroll` maison (IntersectionObserver via Motion, nettoyé automatiquement).
- Prévu : transitions de pages, typographie, profondeur, produits, navigation, panier latéral,
  filtres, chargement — **non développé** en phase 0.

## Laboratoire `/lab`

Page interne (développement ; préproduction avec `ENABLE_LAB=true` ; **jamais** en production) :
état de l'environnement, toutes les marques sur clair et sombre, typographie, couleurs, composants et états, icônes,
validation serveur, mouvement, responsive. Servira de laboratoire de composants.

## Logo

Voir `docs/BRAND_ASSETS.md`. `<Logo context="…" />` choisit la déclinaison (en-tête desktop /
mobile : Horizontal Lockup 40 / 32 px ; en-tête compact : symbole 32 px → Micro Mark ; pied de
page : Full Signature 144 px ; chargement : symbole 64 px). Couleur héritée (`currentColor`) :
aucun choix manuel entre version claire et sombre.
