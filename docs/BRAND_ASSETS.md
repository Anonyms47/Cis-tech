# Ressources de marque — analyse et déclinaisons

Source : `CIS-TECH_Pack_Logos.zip` (SHA-256 `377be2da…eb75`), 7 PNG, extraction isolée,
aucun lien symbolique ni chemin traversant. Originaux conservés **intacts et en lecture seule**
dans `brand-source/original-pack/` (empreintes vérifiées par `SHA256SUMS`, le script et un test).

## Constats principaux

1. **Référence prioritaire** : `Reference/logo-original-site.png` — encre noire (#121216 mesuré,
   compression) sur **fond blanc opaque**, 666 × 1000 px, logo utile ≈ 486 px de large.
   Contient le lockup complet **et** un petit emblème isolé. Résolution limitée, artefacts.
2. **L'emblème original est un octogone** plein, avec anneau intérieur en réserve, ouvert à gauche
   et à droite pour les tirets, et un « C » en réserve.
3. **Slogan** : l'original écrit « La Technologie **a** portée de main » (sans accent). Les
   variantes ont corrigé en « **à** » ; le point du connecteur central **chevauche l'accent**.
   → Décision CIS-TECH requise (D-002).
4. **Typographie** : les variantes redessinent le texte (police proche mais non identique).
5. **Voile alpha** : 2 à 21 % de pixels avec alpha 1–15 (≤ 6 %) autour des formes ; nettoyé
   dans les dérivés (alpha < 16 → 0). Aucun pixel n'atteint 255 dans 01/02/05 (max 254).
6. Aucun fichier vectoriel n'est fourni. **Aucune vectorisation n'a été réalisée** : les sources
   sont des PNG matriciels (D-001).

## Fiche par fichier

| Fichier                            | Format réel      | Dimensions                 | Transparence                              | Qualité                                | Fidélité à l'original                                                                                             | Statut                             | Usage                                                             |
| ---------------------------------- | ---------------- | -------------------------- | ----------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------- |
| `Reference/logo-original-site.png` | PNG RGBA, opaque | 666×1000 (utile 486×515)   | Non (fond blanc)                          | Faible : basse résolution, compression | Référence                                                                                                         | **Référence**                      | Comparaison ; `logo-original-reference.png` détouré par luminance |
| `01-logo-principal-noir.png`       | PNG RGBA         | 1536×1024 (utile 1278×870) | Oui, voile léger                          | Bonne, nette                           | Fidèle (octogone plein, C en réserve) ; texte redessiné ; « à »                                                   | **Exploitable, provisoire**        | Logo fonds clairs ; source de l'emblème clair, favicons, icônes   |
| `02-logo-principal-blanc.png`      | PNG RGBA         | 1536×1024 (utile 1364×929) | Oui, voile 21 %                           | Bonne                                  | **Partielle** : emblème « au trait » (anneau supplémentaire, intérieur évidé) ; connecteurs **soudés** à l'anneau | **Exploitable sous réserve**       | Logo fonds sombres                                                |
| `03-embleme-noir.png`              | PNG RGBA         | 1254×1254                  | Oui                                       | Nette                                  | **NON FIDÈLE : hexagone (6 côtés)** au lieu de l'octogone                                                         | **REJETÉ**                         | Aucun                                                             |
| `04-embleme-blanc.png`             | PNG RGBA         | 1254×1254 (utile 871×885)  | Oui, voile 8 %                            | Bonne                                  | Octogone ; même interprétation « au trait » que 02                                                                | **Exploitable sous réserve**       | Emblème fonds sombres                                             |
| `05-logo-marine-cyan.png`          | PNG RGBA         | 1536×1024                  | Oui                                       | Bonne                                  | Fidèle en forme ; couleurs marine #02173F / cyan #00CBFD non officielles ; illisible sur fond sombre              | **Exploration non approuvée**      | Aucun en production                                               |
| `06-logo-compact.png`              | PNG RGBA         | 1122×1402 (utile 858×657)  | Partielle : réserves blanches **opaques** | Bonne                                  | Fidèle mais **n'est pas compact** (même lockup), marges 395/350 px, texte noir illisible sur sombre               | **Non retenu** (redondant avec 01) | Aucun                                                             |

## Déclinaisons générées (`pnpm brand:build`)

Opérations autorisées : nettoyage du voile, normalisation de l'encre (#0A0A0A / #FFFFFF),
recadrage, extraction de composantes connexes, redimensionnement **proportionnel**, composition
sur fond uni. Aucun redessin. Chaque fichier a été contrôlé visuellement (damier, blanc, noir,
magenta ; favicons à taille réelle sur onglets clair et sombre).

| Fichier                                                        | Dimensions | Source                        | Statut                           | Usage                                          |
| -------------------------------------------------------------- | ---------- | ----------------------------- | -------------------------------- | ---------------------------------------------- |
| `logos/logo-primary-on-light.png`                              | 1282×874   | 01                            | provisoire                       | Fonds clairs, footer clair                     |
| `logos/logo-primary-on-dark.png`                               | 1367×932   | 02                            | provisoire (réserve figure/fond) | Fonds sombres, footer sombre                   |
| `logos/logo-exploration-navy-cyan.png`                         | 1297×845   | 05                            | exploration                      | Lab uniquement                                 |
| `logos/logo-original-reference.png`                            | 489×328    | original                      | référence                        | Comparaison                                    |
| `symbols/symbol-on-light.png`                                  | 498×505    | emblème extrait de 01         | provisoire                       | Navigation mobile, fonds clairs                |
| `symbols/symbol-on-dark.png`                                   | 875×889    | 04                            | provisoire (réserve)             | Navigation mobile sombre                       |
| `symbols/symbol-badge.png`                                     | 498×505    | 01 + réserves blanches        | provisoire                       | Écran de chargement, avatars ; source favicons |
| `favicons/favicon-16.png`, `-32.png`, `favicon.ico` (16/32/48) | —          | badge                         | provisoire                       | Onglets (lisibles sur thèmes clair et sombre)  |
| `app-icons/apple-touch-icon.png`                               | 180        | emblème sur blanc             | provisoire                       | iOS                                            |
| `app-icons/icon-192.png`, `icon-512.png`                       | 192 / 512  | emblème sur blanc             | provisoire                       | PWA                                            |
| `app-icons/icon-maskable-512.png`                              | 512        | emblème 56 % (zone sûre 80 %) | provisoire                       | PWA maskable                                   |

**Limites constatées :** favicon 16 px peu lisible (détails trop fins — une version simplifiée
serait une décision de marque) ; aucune version **sans slogan** ni **horizontale** : le slogan
devient illisible sous ~96 px de haut (en-tête desktop à 56 px : slogan décoratif, D-004).
Images de réseaux sociaux (Open Graph) **non générées** (décision artistique).

## Composant `Logo`

`<Logo context="header-desktop|header-mobile|footer|loader" surface="light|dark" />` ou
`variant="full|symbol|badge"` + `height`. Ne peut sélectionner **que** des variantes
« provisional » (test unitaire). Proportions calculées depuis les dimensions réelles.
