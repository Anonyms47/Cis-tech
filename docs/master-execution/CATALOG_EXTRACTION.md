# Collecte du catalogue public (ST-02, BR-02)

## Méthode

- Source : `https://www.cis-tech.store/` — `index.html`, `produits.html`, `collections.html`,
  `apropos.html` et les ressources qu'elles chargent normalement. `robots.txt` : absent (404).
- Outil : `scripts/catalog/extract-official.mjs` — Chromium réel (JavaScript actif), **requêtes GET
  uniquement** (toute autre méthode est bloquée par le script), aucun formulaire, aucun panier,
  aucun lien WhatsApp ouvert, aucune zone privée.
- Les produits sont définis côté client dans `config.js` (variables `STORE_CONFIG`,
  `COLLECTIONS`, `PRODUCTS`) ; le script les **lit** dans la page après rendu. Le nombre de
  cartes rendues (`.product-card`) est compté séparément pour contrôle d'exhaustivité.
- Normalisation : `scripts/catalog/normalize-official.mjs` → `data/catalog/catalog.products.json`
  conforme à `docs/master/data/catalog.schema.json`, avec provenance par champ.
- Images : seules celles du domaine officiel sont téléchargées (adressage par contenu,
  `public/images/catalog/`). Images hébergées chez des tiers (Pinterest, Google) : **non
  téléchargées**, `usagePermission: "restricted"`.

## Résultats (instantané `2026-12-09T23:03:12Z`)

| Mesure                                   | Valeur                                                     |
| ---------------------------------------- | ---------------------------------------------------------- |
| Cartes produit rendues (`produits.html`) | 40                                                         |
| Enregistrements `PRODUCTS`               | 40 (égalité vérifiée)                                      |
| Produits uniques après dédoublonnage     | 40 (slugs uniques)                                         |
| Collections (`COLLECTIONS`)              | 10, toutes rapprochées d'au moins un produit               |
| Prix                                     | 1 000 à 50 000 F CFA, entiers, tous renseignés             |
| Variantes                                | couleurs (13 produits) ; modèles AirPods (3 coques)        |
| Images officielles                       | 62 références, 58 fichiers uniques, 0 échec                |
| Images tierces exclues                   | 25 références                                              |
| Disponibilité affichée                   | **aucune** → `unknown` pour tous                           |
| Garantie affichée                        | **aucune** → `null`                                        |
| Caractéristiques structurées             | **aucune** → `{}` (rien n'est déduit du nom ou de l'image) |

## Anomalies (`data/catalog/extraction-report.json`)

| Type                             | Produits                                                                                                 | Traitement                                                        |
| -------------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Identifiant source en double     | 26 (Lampe LED Selfie Magnétique / Chargeur iPhone USB-C), 30 (Coque Be You Rose / Argentée)              | Clé = identifiant + slug ; signalé                                |
| Aucune image du domaine officiel | AirPods Max, Coque AirPods Basics, Casque P9, Mini Ventilateur Climatisé, Apple Pencil, Câble USB-C 240W | Visuel de secours neutre ; photo réelle à obtenir                 |
| Même photo pour deux produits    | Power Bank 10000mAh et Power Bank 20000mAh                                                               | Signalé : photo spécifique au SKU à obtenir                       |
| Espaces superflus dans le nom    | Support Ordinateur, Coque … Porshe, Casque JBL Tune M-65                                                 | Nom nettoyé ; libellé source conservé dans l'instantané           |
| Orthographe source               | « Porshe », « Trepieds », « Air Pods Pro 3 »                                                             | **Conservée** (libellé exact) ; correction à valider par CIS-TECH |

## Contrôle visuel (échantillon)

Planche contact des 57 images téléchargées examinée le 09/12/2026 : chaque image correspond au
produit et à la couleur indiqués, sauf le cas des deux power banks ci-dessus.

## Points d'attention commerciaux (non tranchés, voir `docs/master/data/UNKNOWN_REGISTER.md`)

- Noms de marques tierces (AirPods, Apple Watch, Apple Pencil, Bose, JBL, Sony) : l'authenticité
  n'est **pas** établie (prix de 5 000 à 10 000 F CFA). La plateforme affiche le libellé exact de
  la source, sans mention « original », et prévoit une mention à valider avec CIS-TECH.
- Engagements publiés : « Livraison rapide & gratuite » (à propos), « Livraison rapide à Dakar »,
  « Paiement à la livraison », « Commande en 2 clics sur WhatsApp », « Produits testés & vérifiés ».
  Portée, zones et délais non précisés : affichés uniquement comme « annoncé par CIS-TECH, à confirmer ».
- Contacts publiés : 76 444 81 00 (également `STORE_CONFIG.whatsapp`), 77 625 28 37, 76 131 18 03.
  Le référentiel du dossier maître indique `+22176131803` (8 chiffres, invalide) : la page montre
  `76-131-18-03`, soit `+221761311803`. Aucun de ces numéros n'est utilisable en démonstration.
- Les catégories du site (10) diffèrent des 5 univers du dossier maître : les univers sont un
  **regroupement visuel** qui conserve la catégorie d'origine.
- Droits d'usage des photos : inconnus. Usage limité à la démonstration privée authentifiée.

## Reproduire

```bash
node scripts/catalog/extract-official.mjs       # nouvel instantané horodaté (jamais d'écrasement)
node scripts/catalog/normalize-official.mjs     # normalisation + images (réseau)
node scripts/catalog/normalize-official.mjs --offline   # normalisation seule
```
