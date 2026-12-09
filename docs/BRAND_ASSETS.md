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
   → Phase 0.1 (D-002) : « à » dans les **nouvelles** compositions ; l'original reste intact.
4. **Typographie** : les variantes redessinent le texte (police proche mais non identique).
5. **Voile alpha** : 2 à 21 % de pixels avec alpha 1–15 (≤ 6 %) autour des formes ; nettoyé
   dans les dérivés (alpha < 16 → 0). Aucun pixel n'atteint 255 dans 01/02/05 (max 254).
6. Aucun fichier vectoriel n'est fourni. Phase 0 : aucune vectorisation. **Phase 0.1 : une
   reconstruction vectorielle a été réalisée et mesurée** (voir ci-dessous, D-001). Elle n'est
   pas un fichier officiel de CIS-TECH.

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

## Système de marque vectoriel (Phase 0.1, `pnpm brand:marks`)

Concept créatif : **Connected by Design**. Une **géométrie de référence unique**
(`scripts/brand/build_brand_marks.py`) produit toutes les déclinaisons ; aucune n'est dessinée
séparément. Statut de toutes les ressources : **provisoire — non approuvée par CIS-TECH**.

### Construction de l'emblème (grille R = 100)

Octogone **régulier**, sommet en haut, comme l'original. Proportions ajustées sur l'emblème du
logo original par optimisation du recouvrement, puis arrondies :

| Élément                                         | Valeur (unités, R = 100)              |
| ----------------------------------------------- | ------------------------------------- |
| Anneau extérieur (= trait du C)                 | 14                                    |
| Bande intérieure en réserve                     | 10                                    |
| Coupure horizontale de la bande                 | ± 13                                  |
| Connecteurs (pointe extérieure à 45°)           | hauteur 13, de 44 à 64 (+ pointe 6,5) |
| « C » : rayons extérieur / intérieur, ouverture | 38 / 24, ± 33°                        |

Wordmark : contours **Montserrat SemiBold** (SIL OFL 1.1, `brand-source/fonts/`, licence jointe),
police la plus proche des lettres de l'original parmi 12 candidates ; lettres placées aux
positions mesurées sur la variante 01 (wordmark recentré de 3 unités). Slogan des nouvelles
compositions : « La Technologie à portée de main » en **Manrope Medium** (aucune police libre ne
correspond au slogan original). Seuls les contours des lettres utilisées sont intégrés.

### Comparaison à la référence (`pnpm brand:verify`)

Rendu **Chromium** des SVG, binarisation, alignement, comparaison pixel à pixel
(IoU = intersection / union). Superpositions : `docs/brand/verification/*.png`
(noir = commun, rouge = référence seule, bleu = reconstruction seule).

| Comparaison                                        | IoU   | Référence seule | Reconstruction seule | Écart de proportions |
| -------------------------------------------------- | ----- | --------------- | -------------------- | -------------------- |
| Brand Symbol / emblème du logo **original**        | 0,885 | 3,8 %           | 7,7 %                | −3,1 %               |
| Brand Symbol / emblème de la variante 01           | 0,845 | 4,5 %           | 11,0 %               | +1,4 %               |
| Full Signature (hors slogan) / lockup **original** | 0,722 | 14,4 %          | 13,3 %               | 0,1 %                |
| Full Signature (hors slogan) / variante 01         | 0,749 | 16,0 %          | 9,2 %                | −1,3 %               |

Lecture : l'emblème est très proche de l'original ; l'écart restant vient surtout de la
légère déformation horizontale de l'original (3 %) et de l'anticrénelage d'une image basse
résolution. Sur la composition complète, les écarts tiennent aux imprécisions de placement de
l'original (emblème et filets légèrement décalés) et aux lettres irrégulières de l'image
générée, que la reconstruction régularise. **Validation visuelle par CIS-TECH requise.**

### Déclinaisons

| Déclinaison           | Fichiers (`public/brand/marks/`)                  | viewBox       | Usage                                                                                                                                                       |
| --------------------- | ------------------------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Full Signature**    | `full-signature-{obsidian,white}.svg` (20,7 Ko)   | 520,5 × 363,5 | Pied de page, documents, pages institutionnelles (≥ 96 px de haut)                                                                                          |
| **Horizontal Lockup** | `horizontal-lockup-{obsidian,white}.svg` (3,8 Ko) | 858,3 × 200   | En-tête desktop (40 px) et mobile (32 px) — sans slogan                                                                                                     |
| **Compact Signature** | `compact-signature-{obsidian,white}.svg` (3,8 Ko) | 340 × 281,1   | Espaces carrés (cartes, écrans de partage)                                                                                                                  |
| **Brand Symbol**      | `brand-symbol-{obsidian,white}.svg` (0,7 Ko)      | 200 × 200     | Emblème seul > 32 px (chargement, avatars)                                                                                                                  |
| **Micro Mark**        | `micro-mark-{obsidian,white}.svg` (0,4 Ko)        | 200 × 200     | ≤ 32 px : favicons ; même octogone et même centre, bande et connecteurs supprimés, « C » renforcé (rayons 50 / 26)                                          |
| **Motion Mark**       | `motion-mark.svg` (1,1 Ko)                        | 200 × 200     | Parties nommées (`data-part` : octagon, bandTop, bandBottom, linkLeft, linkRight, letter) dans un masque, prêtes à animer. **Aucune animation développée.** |

Icônes générées depuis la même géométrie : `favicons/favicon.svg` (Micro Mark, bascule
Obsidian/blanc selon le thème du navigateur), `favicon-16.png`, `favicon-32.png`, `favicon.ico`
(16/32/48, réserves blanches opaques), `app-icons/apple-touch-icon.png` (180),
`icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (symbole à 56 %, zone sûre 80 %).
Couleurs : Obsidian `#08090B` / Pure White `#FFFFFF`. La variante marine/cyan reste une
**exploration** : aucune déclinaison n'en est produite.

Génération **reproductible octet pour octet** (vérifiée par deux exécutions successives),
dépendances figées (`scripts/brand/requirements.txt`). Contrôle visuel réalisé sur fonds
blanc, Obsidian et Carbon, et à 16, 20, 24, 32 et 36 px.

## Dérivés raster historiques (Phase 0, `pnpm brand:build`)

> **Remplacés** par le système vectoriel pour tout usage dans le site. Conservés (logos et
> emblèmes uniquement) pour comparaison ; favicons et icônes sont désormais générés depuis la
> géométrie vectorielle.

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

## Composant `Logo` (Phase 0.1)

`<Logo context="header-desktop|header-mobile|header-compact|footer|loader" />` ou
`variant="full-signature|horizontal|compact|symbol"` + `height`. SVG **inline**, couleur
`currentColor` : Obsidian sur surface claire, blanc dans une section `data-surface="dark"`,
sans choix manuel. Le symbole bascule automatiquement sur le **Micro Mark à ≤ 32 px**.
Nom accessible « CIS-TECH » (signature complète : avec le slogan) ou `decorative`.
Ne peut afficher que des marques au statut `provisional` (tests unitaires et de composant).
