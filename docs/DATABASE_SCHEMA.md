# Schéma de données (proposition)

PostgreSQL (Supabase, version 17 prévue ; testé localement sur 16.15). 9 migrations
versionnées dans `supabase/migrations/`, toutes **appliquées et testées** (`pnpm test:db`).

## Conventions

- Clés primaires `uuid` (`gen_random_uuid()`) ; journaux en `bigint identity`.
- **Montants : `bigint` (domaine `amount_xof`, 0 … 1 milliard), F CFA entiers.** Jamais de flottant.
  ⚠️ Un cast SQL `numeric → bigint` **arrondit** (`10.5 → 11`) : interdit dans le code ; les
  entrées texte/JSON de l'API sont, elles, rejetées.
- Téléphones : domaine `phone_e164`. Slugs : domaine `slug`.
- `timestamptz` partout ; affichage en Africa/Dakar.
- `is_demo` sur produits, clients, commandes, zones : marque les données fictives.
- Fonctions internes dans le schéma `private` (non exposé par l'API), `SECURITY DEFINER`
  avec `search_path = ''`.

## Entités (≈ 30 tables)

| Domaine             | Tables                                                                                                                                                   |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Comptes & accès     | `profiles`, `roles`, `permissions`, `role_permissions`, `staff_members`                                                                                  |
| Catalogue           | `brands`, `categories` (arbre), `products`, `product_variants`, `variant_costs`, `product_images`, `product_specs`, `collections`, `collection_products` |
| Stocks              | `inventory_levels` (on_hand, reserved, available calculé), `stock_movements` (journal)                                                                   |
| Clients & livraison | `customers` (invités possibles), `addresses` (repère/landmark), `delivery_zones`                                                                         |
| Commandes           | `orders`, `order_items`, `order_events`, `order_documents` (D-048), `order_status_history`, `payments`, `shipments`                                      |
| Engagement          | `promotions`, `promo_codes`, `wishlist_items`, `return_requests`, `return_items`, `warranty_claims`                                                      |
| Plateforme          | `settings`, `analytics_events`, `audit_log`, `catalog_import_batches` (D-051)                                                                            |

Choix notables :

- **`variant_costs` séparée** : les variantes sont lisibles publiquement, les prix de revient non
  (RLS par ligne, pas par colonne).
- Utilisateurs = `auth.users` (Supabase) ; marques et comparateur sans table dédiée inutile
  (comparaison côté client à partir de `product_specs`).
- Pas de table « avis clients » : **aucun avis fictif** ne sera publié.

## Intégrité garantie par la base

| Règle                     | Mécanisme                                                                                                                                                                                                              |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Totaux cohérents          | `CHECK (total = sous-total − remise + livraison)`, remise ≤ sous-total                                                                                                                                                 |
| Prix figés à la commande  | Copie dans `order_items` (nom, SKU, prix unitaire, garantie) ; `line_total` généré ; triggers d'immutabilité des montants et lignes                                                                                    |
| Prix barré honnête        | `compare_at_price_xof > price_xof`                                                                                                                                                                                     |
| Pas de survente           | `0 ≤ reserved ≤ on_hand` ; `private.reserve_stock` = mise à jour conditionnelle atomique (test : 25 réservations concurrentes sur 10 → 10 acceptées)                                                                   |
| Traçabilité du stock      | `public.apply_stock_movement` : variation + journal dans la même transaction                                                                                                                                           |
| Zone active ⇒ tarif connu | `CHECK (not is_active or fee_xof is not null)`                                                                                                                                                                         |
| Historique des statuts    | trigger `order_status_history`                                                                                                                                                                                         |
| Codes-barres valides      | `CHECK private.gtin_valid(barcode)` (GTIN-8/12/13/14, clé mod 10) + index unique partiel ; code interne EAN-13 préfixe 20 par séquence                                                                                 |
| Compatibilité honnête     | `basis` (vendeur / équipe) ; une vérification de l'équipe est confirmée ou incompatible avec preuve ; inconnu = aucune ligne ; lignes relevées protégées en démonstration (D-054)                                      |
| Photos sûres              | `media_objects` : chemin `media/<uuid>(-thumb).webp`, signature RIFF/WEBP, taille et dimensions bornées, `sha256` ; écriture seulement par `catalog_image_*` ; lecture RLS (produit visible ou `catalog.read`) (D-055) |
| Marques uniques           | index unique sur `private.normalize_search(btrim(name))` (accents et casse ignorés) ; `brands.is_demo`                                                                                                                 |
| Audit                     | triggers sur 18 tables ; valeurs complètes sauf tables à données personnelles (noms de colonnes seulement) ; append-only                                                                                               |

## Suppression et archivage

- Catalogue : `status` draft/active/archived (+ `archived_at`) ; `ON DELETE RESTRICT` dès qu'un
  historique existe. Les commandes survivent à la suppression d'une variante (`SET NULL` + copie).
- Imports du catalogue (D-051) : lot `staged` purgé après 7 jours ; lot `applied` conservé avec son
  rapport. `private.purge_demo_data()` supprime les lots fictifs et archive (sans supprimer) un
  produit fictif encore cité par une commande conservée (lignes de commande immuables).
- Clients : suppression du compte ⇒ `customers.user_id` à NULL (commandes conservées).
  Politique de conservation / anonymisation RGPD-CDP à définir (loi sénégalaise n° 2008-12).

## Politiques d'accès (RLS activée sur toutes les tables)

- **Public (anon)** : catalogue _publié_ seulement, zones de livraison actives, paramètres
  publics, disponibilité par niveau (`get_storefront_availability`, sans quantités ;
  l'ancienne `get_variant_availability` est réservée au serveur depuis D-042).
- **Client** : sa fiche, ses adresses, ses commandes et lignes, ses favoris ; création de
  retours/garanties sur ses propres commandes, statut initial imposé.
- **Équipe** : selon permissions (`private.has_permission`). Anti-escalade : nul ne modifie sa
  propre fiche `staff_members`.
- **Documents (`order_documents`)** : lecture `orders.read` ; émission/annulation par
  `order_document_issue` / `order_document_void` (`orders.manage`) ; immuables (déclencheur),
  numérotation transactionnelle `private.document_sequences`.
- **Catalogue (D-049)** : lecture `catalog.read` (brouillons, archivés), coûts `margins.view` ;
  aucune écriture directe : `catalog_product_create`, `catalog_product_update`,
  `catalog_product_set_status`, `catalog_variant_save`, `catalog_variant_set_cost`, avec
  verrou `products.version` ; `products.staff_edited_fields` trace les champs relevés modifiés.
- **Aucune écriture client sur `orders`** : la création passera par une fonction serveur qui
  recalcule les prix depuis le catalogue (module « commande »).

Toutes ces règles sont couvertes par 70 assertions SQL (`tests/db/`).

## Stockage

Bucket `product-media` public en lecture, 5 Mio max, AVIF/WebP/JPEG/PNG uniquement ;
écriture `media.manage`. Revalidation serveur (type réel, dimensions) prévue au téléversement.

## Transactions

Fonctions PL/pgSQL atomiques (stock). La future `place_order` regroupera, dans une seule
transaction : recalcul des prix, réservation du stock, création commande + lignes + paiement.

## Sauvegardes et environnements

Voir `ENVIRONMENTS.md` et `DEPLOYMENT.md` (un projet Supabase par environnement ; sauvegardes
quotidiennes + PITR à activer en production ; export `supabase db dump` avant chaque migration).

## Types TypeScript

À générer après création du projet : `pnpm exec supabase gen types typescript --linked > src/types/database.ts`.

## Vérifications effectuées sur un vrai projet Supabase (2026-12-10)

Projet de démonstration `cis-tech-demo` (D-041). Résultats observés :

| Vérification                                           | Méthode                                                                                    | Résultat                                                                                                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fidélité du schéma                                     | Empreintes SQL comparées base locale / Supabase                                            | Identique (41 tables, 90 politiques, 45 déclencheurs, 37 fonctions) ; 2 contraintes résolues vers `citext` (sans effet)                                     |
| Déclencheur `handle_new_user` sur le vrai `auth.users` | Transaction annulée                                                                        | Profil créé automatiquement                                                                                                                                 |
| `auth.uid()`, rôles réels, contexte d'équipe           | Transaction annulée                                                                        | Corrects (`order_operator`)                                                                                                                                 |
| Vente rapide complète                                  | `quick_sale` sous l'identité d'un agent                                                    | Commande clôturée, livrée, payée ; prix relu en base (prix fourni ignoré) ; `is_demo` ; rejeu idempotent                                                    |
| Refus d'accès                                          | Mise à jour directe d'une commande, vente par le service client, `place_order` en visiteur | Tous refusés (42501)                                                                                                                                        |
| Isolation                                              | Client sans commande, visiteur                                                             | 0 commande visible ; stock invisible au service client                                                                                                      |
| Audit et stock                                         | Après la vente                                                                             | 7 étapes attribuées à l'agent ; 3 mouvements de stock ; 9 lignes d'audit                                                                                    |
| API REST publique (PostgREST)                          | `curl` avec la clé publique                                                                | RPC sensibles refusées (401/42501) ; tables privées vides ; insertion de produit refusée par RLS ; modification d'un paramètre sans effet (vérifié en base) |
| Audit de sécurité Supabase                             | `get_advisors`                                                                             | 13 alertes → 9, toutes voulues (D-042)                                                                                                                      |
| Audit de performance Supabase                          | `get_advisors`                                                                             | 7 clés étrangères indexées ; index « inutilisés » et politiques multiples : informatif sur une base vide                                                    |

| Migrations `order_assignment` et `order_documents` (même jour, accord du 2026-12-10) | `apply_migration`, puis transaction annulée sous un compte authentifié sans rôle | RLS active sur `order_documents`, déclencheur d'immuabilité présent, axes `assignment`/`document` ; `order_document_issue`, `order_assign`, `order_assignees` et mise à jour directe de `assigned_to` refusés (42501) ; aucun document visible |
| Nouvel audit de sécurité Supabase | `get_advisors` | 4 nouvelles alertes « fonction SECURITY DEFINER exécutable » (`order_assign`, `order_assignees`, `order_document_issue`, `order_document_void`) : voulues, chaque fonction vérifie la permission en premier (même motif que D-042) |
| Migration `catalog_admin` (accord du 2026-12-11) | `apply_migration` (contenu identique au fichier, commentaires abrégés), puis contrôles de droits et transaction annulée sous un compte authentifié sans rôle | Colonnes `version` et `staff_edited_fields` présentes, `catalog.real_edits_enabled` = false ; aucun droit d'écriture directe pour `anon` et `authenticated` sur produits, variantes et coûts ; fonctions privées non exécutables ; génération de slug sans accents vérifiée ; `catalog_product_create`, `catalog_variant_set_cost` et mise à jour directe de `products` refusés (42501) |
| Audit de sécurité après `catalog_admin` | `get_advisors` | 5 nouvelles alertes « fonction SECURITY DEFINER exécutable par un utilisateur connecté » (fonctions `catalog_*`), voulues : chacune vérifie `catalog.write` (et `margins.view` pour le coût) avant toute action (D-042, D-049) |
| Migration `catalog_import` (accord du 2026-12-11) | `apply_migration` (contenu identique au fichier), puis contrôles de droits et transaction annulée sous un compte authentifié sans rôle | RLS active ; aucun droit `SELECT` pour `anon`, aucun `INSERT`/`UPDATE` pour `authenticated` ; dépôt, application et insertion directe refusés (42501) ; aucun lot visible. Les 24 migrations du dépôt sont installées. |
| Audit de sécurité après `catalog_import` | `get_advisors` | 3 nouvelles alertes « fonction SECURITY DEFINER exécutable par un utilisateur connecté » (`catalog_import_stage`, `catalog_import_set_mapping`, `catalog_import_apply`), voulues : chacune vérifie `catalog.write` avant d'agir (D-042, D-051). |
| Migration `catalog_brands_barcodes` (accord du 2026-12-11) | `apply_migration` (contenu identique au fichier ; aucune donnée existante à contrôler : 0 marque, 0 code-barres), puis contrôles de droits et transaction annulée sous un compte authentifié sans rôle | Aucun droit d'écriture directe sur `brands` pour `anon` et `authenticated` ; `next_internal_barcode` non exécutable ; index uniques présents ; clé GTIN vérifiée (4006381333931 accepté, 4006381333932 refusé) ; `catalog_brand_save`, `catalog_product_set_brand`, `catalog_variant_set_barcode` et insertion directe refusés (42501). Les 25 migrations du dépôt sont installées. |
| Audit de sécurité après `catalog_brands_barcodes` | `get_advisors` | 3 nouvelles alertes « fonction SECURITY DEFINER exécutable par un utilisateur connecté » (`catalog_brand_save`, `catalog_product_set_brand`, `catalog_variant_set_barcode`), voulues : chacune vérifie `catalog.write` avant d'agir (D-042, D-053). |
| Migration `catalog_compatibility` (accord du 2026-12-11) | `apply_migration` (contenu identique au fichier ; projet sans modèle ni compatibilité), puis contrôles de droits et transaction annulée sous un compte authentifié sans rôle | 4 nouvelles colonnes présentes ; plus aucune politique d'écriture ni droit d'écriture directe sur `device_models` et `product_compatibility` ; `catalog_device_save`, `catalog_compatibility_set`, `catalog_edits_are_demo` et insertion directe refusés (42501). Les 26 migrations du dépôt sont installées. |
| Audit de sécurité après `catalog_compatibility` | `get_advisors` | 3 nouvelles alertes (23 → 26) « fonction SECURITY DEFINER exécutable par un utilisateur connecté » (`catalog_device_save`, `catalog_compatibility_set`, `catalog_edits_are_demo`), voulues : chacune vérifie `catalog.write` ou `catalog.read` avant d'agir (D-042, D-054). |
| Migration `catalog_media` (autorisation générale de l'utilisateur, 2026-12-11) | `apply_migration` (contenu identique au fichier ; projet sans aucune photo), puis transaction annulée sous un compte connecté sans rôle d'équipe | `catalog_image_add`, `catalog_image_delete`, insertion directe dans `product_images` et dans `media_objects` : toutes refusées (42501) ; aucun octet de photo visible |
| Audit de sécurité après `catalog_media` | `get_advisors` | 3 nouvelles alertes (26 → 29) « fonction SECURITY DEFINER exécutable par un utilisateur connecté » (`catalog_image_add`, `catalog_image_update`, `catalog_image_delete`), attendues : chacune exige `catalog.write` (D-042, D-055) |

Aucune donnée ne reste dans le projet après ces tests (transactions annulées).

## Vérifications restant à faire sur une vraie pile Supabase

Les migrations sont conservées telles quelles. Les tests actuels (`pnpm test:db`) s'exécutent sur
**PostgreSQL 16 avec un stub** reproduisant `auth.uid()`, `auth.jwt()`, les rôles `anon` /
`authenticated` / `service_role` et `storage.objects`. Ils prouvent la logique SQL, **pas** le
comportement de Supabase. Les lignes ci-dessous restent à faire une fois l'application raccordée au
projet de démonstration (D-041) :

| Domaine                     | Vérification attendue                                                                                                                                                                     |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentification réelle     | Inscription, connexion, jetons JWT réels ; `getClaims()` côté serveur ; rafraîchissement de session dans `proxy.ts`                                                                       |
| RLS                         | Rejouer les 41 assertions avec de vrais jetons `anon` / `authenticated` via l'API REST (PostgREST), pas seulement SQL                                                                     |
| Permissions (RBAC, D-017)   | Chaque rôle (5 proposés) ne voit et ne modifie que son périmètre ; `has_permission` non exposé à `anon` ; escalade impossible                                                             |
| Stockage                    | Politiques réelles du bucket : refus d'écriture client, types MIME et taille (5 Mio) appliqués par Supabase Storage, chemins contraints ; décision public/privé du bucket `product-media` |
| Transactions                | Création de commande atomique (lignes, totaux, réservation) avec rollback complet en cas d'erreur, via l'API réelle                                                                       |
| Concurrence                 | Rejouer le test 25 réservations / stock 10 contre la base Supabase (pooler Supavisor, mode transaction)                                                                                   |
| Réservations                | Expiration des réservations, idempotence, aucune vente au-delà du disponible                                                                                                              |
| Libérations de stock        | Annulation, expiration et retour libèrent exactement la quantité réservée ; mouvements de stock journalisés                                                                               |
| Sauvegardes et restauration | Sauvegarde du projet (selon l'offre retenue), **test de restauration** effectif sur un projet séparé, procédure documentée                                                                |
| Types                       | Régénérer `src/types/database.ts` avec `supabase gen types` et comparer aux types écrits à la main                                                                                        |
