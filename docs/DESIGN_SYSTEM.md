# Design system — fondations (provisoires)

Point de départ : le **noir et blanc** du logo original. La piste marine/cyan (variante 05) est
une **exploration secondaire non approuvée**. Aucune décision artistique irréversible n'a été prise.

## Tokens (`src/styles/tokens.css`)

Deux niveaux : **primitives** (`--brand-*`, `--neutral-*`, `--feedback-*`) et **sémantiques**
(`--color-background`, `--color-text`, `--color-interactive`…), seules utilisées par les
composants et exposées à Tailwind (`bg-surface`, `text-fg-muted`, `bg-interactive`…).
Le basculement clair/sombre se fait par section : `data-surface="dark"`.

Catégories couvertes : marque, fonds, surfaces, texte, bordures, interactif, succès, erreur,
avertissement, information, désactivé, typographies, tailles (échelle fluide `clamp`), graisses,
interlignages, espacements (grille 4 px), rayons, ombres, z-index (échelle fermée), durées,
courbes, breakpoints (375 / 640 / 768 / 1024 / 1280 / 1536), largeurs maximales, marges de sécurité
(`env(safe-area-inset-*)`), cible tactile 44 px.

| Valeur                            | Statut                                             |
| --------------------------------- | -------------------------------------------------- |
| Encre `#0A0A0A`, papier `#FFFFFF` | **mesurées** sur le logo                           |
| Marine `#02173F`, cyan `#00CBFD`  | **exploration** (non utilisées par les composants) |
| Tout le reste                     | **provisoire**                                     |

Les **contrastes WCAG 2.2 AA** de 15 paires sémantiques sont vérifiés automatiquement
(`tests/unit/design-tokens.test.ts`). Le test a révélé une bordure de champ à 2,94:1 ;
corrigée à `#8C8C94` (3,34:1, critère 1.4.11).

## Typographies provisoires (D-005)

| Rôle   | Police                   | Licence     | Raison                                                                                            |
| ------ | ------------------------ | ----------- | ------------------------------------------------------------------------------------------------- |
| Titres | Space Grotesk (variable) | SIL OFL 1.1 | Grotesque géométrique à caractère technique, cohérente avec le lettrage géométrique du logo       |
| Texte  | Inter (variable)         | SIL OFL 1.1 | Lisibilité écran exceptionnelle aux petites tailles, chiffres tabulaires (prix, caractéristiques) |

Auto-hébergées (Fontsource → `next/font/local`), sous-ensemble latin (couvre é, à, ç, œ et U+202F),
`display: swap`, police de repli ajustée (CLS). **À valider** ; alternatives à étudier en phase 1.

## Composants

Implémentés (socle) : `Button`/`ButtonLink`, `IconButton` (libellé obligatoire), `Input`
(libellé, aide, erreur accessibles), `Badge`, `Skeleton`, `Container`, `Section`, `Logo`,
`Price` (provisoire), `DemoBanner`, `SkipLink`, `Reveal`, `MotionProvider`.

Prévus en phase 1 (décision D-009 : primitives Radix UI accessibles + style maison) :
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
état de l'environnement, logos clair/sombre, typographie, couleurs, composants et états, icônes,
validation serveur, mouvement, responsive. Servira de laboratoire de composants.
