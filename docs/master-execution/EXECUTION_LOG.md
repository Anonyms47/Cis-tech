# Journal d'exécution

## Entrée 1 — Reprise et collecte du catalogue

Phase : 0.1 (vérification) + 3 (collecte) | Date UTC : 2026-12-09 | Commit de départ : `d9a100b` |
Environnement : conteneur Linux, Node 22.23.5, Chromium Playwright 1.63, PostgreSQL 16.

- Préconditions : dossier maître extrait (30 fichiers, SHA-256 conformes au manifeste), copié
  intact dans `docs/master/`. ZIP des logos identique à celui de la phase 0 (même SHA-256).
- Exigences traitées : SE-01 (vérification), ST-02, BR-02 (en cours).
- Modifications : `scripts/catalog/extract-official.mjs`, `scripts/catalog/normalize-official.mjs`,
  `data/catalog/**`, `public/images/catalog/**`, `docs/master/**`, `docs/master-execution/**`.
- Tests exécutés : extraction réelle (4 pages HTTP 200, 40 cartes = 40 enregistrements),
  normalisation (40 produits, 0 échec d'image), contrôle visuel de 57 images.
- Non exécutés : import en base (à venir).
- Blocages : voir `BLOCKERS.md`.
- Statut gate phase 3 : EN_COURS.
- Point de reprise : créer la base locale persistante (D-027), la migration additionnelle
  catalogue/commandes/stock (D-029), puis l'import du catalogue observé.

## Entrée 2 — Moteur de commande, modèle de stock, import du catalogue observé

Phase : 3 (import) + 6 (fondations base) | Date UTC : 2026-12-09 | Commit de départ : `8112f27`.

- Exigences traitées : ST-02, CO-01, CO-02, CO-03 (couche base de données).
- Modifications :
  - migrations additionnelles `20261210090000` à `20261210090400` (les 9 d'origine intactes) ;
  - `supabase/seeds/10_catalog_observed.sql` (généré, déterministe), `20_demo_operations.sql`
    (stocks, coûts, zones `[DÉMO]`) ; fixtures phase 0 déplacées dans `tests/db/02_fixtures.sql` ;
  - `record_search_miss` durci : termes vides, d'un caractère, e-mails et numéros ignorés ;
  - empreinte SHA-256 complète des images écrite par `scripts/catalog/build-catalog-sql.mjs` ;
  - tests `10_access_control` / `20_integrity` rendus relatifs au catalogue chargé (mêmes
    propriétés vérifiées, plus « purge : catalogue observé conservé » et « stocks fictifs purgés ») ;
  - nouveau `tests/db/40_search_catalog.test.sql` ; scripts `catalog:*` ; D-026 à D-031.
- Tests exécutés : `pnpm test:db` → 42 + 36 + 36 + 22 assertions OK, concurrence 10/10 et
  moteur 10 confirmées / 15 refusées / 10-10-0, double soumission 1 commande 0 erreur ;
  `pnpm check` → format, lint, types, 226 tests, scan de secrets OK.
- Non exécutés : vraie pile Supabase (BL-01), navigateurs hors Chromium (BL-02).
- Point de reprise : base locale persistante (`pnpm db:dev`), couche d'accès aux données
  (D-026), adaptateur d'authentification (D-028), puis pages de la boutique.

## Entrée 3 — Boutique : panier, commande invitée, suivi, Finder, collections, favoris

Phase : 4 (boutique) + 5 (Finder) + 6 (tunnel) | Date UTC : 2026-12-10 | Commit de départ : `959cd59`.

- Exigences traitées : UX-04, ST-01, ST-04, CO-01, CO-02 (voir `TRACEABILITY.csv`).
- Modifications principales : chiffrage serveur du panier (`src/features/cart/server/quote.ts`),
  tunnel `/commande` en 3 étapes, `placeGuestOrder` → `private.place_order`, jeton de suivi
  HMAC, `/confirmation` (message WhatsApp IN-06, numéros publics bloqués), `/suivi`, `/panier`,
  `/favoris`, `/collections`, `/collections/[slug]`, `/finder`, `/a-propos` ; D-032 à D-034.
- Anomalies trouvées et corrigées :
  - en préproduction, l'optimiseur d'images relit les fichiers locaux SANS en-têtes → toutes
    les photos en 401 ; exception limitée aux photos publiques du catalogue (D-032), testée ;
  - les tests d'intégration tournaient après la purge des données fictives → rechargement ;
  - contraste insuffisant (atténuation par opacité) dans le récapitulatif → supprimée ;
  - liens de navigation vers des pages absentes (404) → pages construites ;
  - coques AirPods rangées dans « Accessoires » par la source → règle « Protéger » documentée.
- Tests exécutés : 262 tests unitaires et composants ; `pnpm test:db` (SQL + 17 tests
  d'intégration) ; `pnpm test:e2e` → 78 réussis, 2 ignorés volontairement (Chromium desktop
  et Android simulé) ; lint, types, format, scan de secrets.
- Non exécutés : Firefox, WebKit, iPhone (BL-02) ; vraie pile Supabase (BL-01).
- Point de reprise : comparateur, « Mon appareil », administration (phase 7) avec
  l'adaptateur d'authentification D-028.

## Entrée 4 — Console d'équipe (CIS Control) : connexion, tableau de bord, commandes, stock

Phase : 7 (administration) | Date UTC : 2026-12-10 | Commit de départ : `2a39c42`.

- Exigences traitées (partiellement) : AD-01, AD-03, AD-04, SE-02, SE-03 (voir `TRACEABILITY.csv`).
- Modifications principales :
  - migration `20261210100000_staff_console.sql` : `private.demo_staff_lookup`,
    `public.staff_context`, `public.adjust_stock`, `public.order_add_note`, privilèges de
    colonne sur `orders`, déclencheur d'affectation, politique `order_events_read` ;
  - connexion d'équipe de démonstration (D-035), session signée, garde de page et d'action ;
  - `/admin` (vue d'ensemble par rôle), `/admin/commandes` (files, recherche, pagination),
    `/admin/commandes/[numero]` (transitions à verrou de version, notes, historique),
    `/admin/stock` (filtres, mouvements, ajustement justifié) ;
  - seed `30_demo_orders.sql` : 11 commandes `[DÉMO]` passées par le moteur réel (D-038).
- Anomalies trouvées et corrigées :
  - **un client pouvait lire `orders.internal_note`** de sa commande → notes déplacées dans le
    journal (axe `note`), masquées au client ; colonne plus écrite (D-036) ;
  - `UPDATE` sur `orders` ouvert à toutes les colonnes non protégées par déclencheur → limité
    à `assigned_to` ;
  - filtre de file en production : JSON doublement encodé (« cannot extract elements from a
    scalar ») → `tx.json` ;
  - le support voyait un stock à zéro au lieu d'un refus → garde `has_permission` en requête ;
  - actions de paiement proposées sur une simple demande → règle `paymentRelevant` ;
  - débordement horizontal mobile (tableau de bord, boîte d'ajustement : éléments `sr-only`
    absolus échappés d'un conteneur défilant) → `min-w-0`, `relative` ;
  - test d'accès SQL dépendant du nombre total de commandes → restreint aux fixtures.
- Tests exécutés : `pnpm test:db` (SQL 43/36/36/22/36 assertions, concurrence, 26 tests
  d'intégration) ; tests unitaires (dont 7 workflow, 4 stock, 15 redirection, 3 jeton) ;
  `pnpm test:e2e` → 102 réussis, 2 ignorés volontairement (Chromium desktop, Android simulé) ;
  captures vérifiées à 1440 et 390/412 px.
- Non exécutés : Firefox, WebKit, iPhone (BL-02) ; Supabase Auth réel et MFA (BL-01).
- Point de reprise : vente rapide (même moteur), affectation, catalogue admin, recherche Ctrl+K.

## Entrée 5 — Vente rapide (AD-03)

Phase : 7 | Date UTC : 2026-12-10 | Commit de départ : `a2f816f`.

- Modifications : migration `20261210110000_quick_sale.sql` (`public.quick_sale`, paramètre
  `orders.real_orders_enabled` = false) ; `/admin/vente-rapide` (recherche nom/SKU, quantités
  bornées au disponible, canal, remise immédiate ou à livrer, paiement constaté) ; entrée
  « Vente » dans la navigation (permission `orders.manage`) ; libellés de paiement et de
  remise au comptoir sur la fiche commande ; D-039, D-040.
- Anomalies trouvées et corrigées : création d'une vente d'équipe attribuée au « Client » ;
  frais « à confirmer » affichés pour une remise au comptoir ; mode de paiement affiché en
  code brut (`cash`) ; « Ouvrir une réclamation » proposé en action principale (rouge) sur
  une commande clôturée ; `setState` synchrone dans un effet (lint React).
- Tests : SQL `60_quick_sale` 23 assertions ; intégration 30/30 ; unitaires 296 ;
  E2E complet 108 réussis, 2 ignorés volontairement (Chromium desktop, Android simulé).
- Non exécutés : Firefox, WebKit, iPhone (BL-02) ; Supabase réel (BL-01).
- Non développé (règles absentes) : remise commerciale, vente sans client, reçu, scan.

## Entrée 6 — Projet Supabase réel et réduction de la surface d'API (BL-01, SE-02)

Phase : 12 (transverse) | Date UTC : 2026-12-10 | Commit de départ : `4b8e613`.
Autorisation : accord de l'utilisateur (Drifty) pour un projet Supabase, un dépôt GitHub privé et
l'usage des logos et photos en démonstration privée.

- Projet `cis-tech-demo` créé (offre gratuite, 0 $, Paris) ; 20 migrations appliquées par MCP.
- Fidélité : empreintes identiques (colonnes, 90 politiques, RLS de 41 tables, 45 déclencheurs,
  37 fonctions) ; 2 contraintes résolues vers `citext` (documenté, D-041).
- Test réel en transaction annulée : profil créé par `handle_new_user`, `auth.uid()`, vente rapide
  clôturée et idempotente, prix relu en base, refus 42501 (mise à jour directe, service client,
  visiteur), isolation client, audit et mouvements de stock. Aucune donnée laissée.
- Audit de sécurité Supabase : 13 alertes. Correction (migration `20261210120000`) :
  `record_search_miss` réservée au serveur, ancienne `get_variant_availability` fermée ; 9 alertes
  restantes voulues (permission vérifiée à l'intérieur), D-042.
- Audit de performance : 7 index de clés étrangères ajoutés (`20261210120100`).
- API REST attaquée en visiteur avec la clé publique : RPC sensibles 401/42501, tables privées
  vides, insertion refusée par RLS, paramètre `orders.real_orders_enabled` inchangé (vérifié).
- Tests : `pnpm test:db` (dont 2 nouvelles assertions de refus et changement de rôle réel dans
  `40_search_catalog`), intégration 30/30.
- Bloqué : raccordement de l'application (Postgres injoignable depuis ce conteneur, mot de passe
  à saisir par l'utilisateur) ; dépôt GitHub (création impossible depuis cette session).

## Entrée 7 — Dépôt GitHub privé et première CI multi-navigateurs (BL-02, BL-03, BL-04)

Date UTC : 2026-12-10 | Commit de départ : `bca9e55`.

- Dépôt `Anonyms47/cis-tech` (privé) raccordé ; historique vérifié avant envoi (aucun fichier
  `.env` ni clé : seules des valeurs factices de test) ; `main` poussée.
- Première CI : qualité et build réussis ; base de données : tous les tests SQL et de
  concurrence réussis, intégration en échec (pnpm absent du job) ; gitleaks : 3 faux positifs
  (clés d'idempotence et mot de passe factices de tests) ; E2E : 213 réussis, 56 échoués.
- Causes des échecs E2E : WebKit appliquait `upgrade-insecure-requests` à `http://localhost` ;
  Firefox signalait la détection d'`eval` de Zod bloquée par la CSP et le défi Basic Auth 401 ;
  les 5 navigateurs partageaient une même clé de limitation de débit (« Trop de tentatives » sur
  Android : la limitation fonctionnait) ; préchargements RSC annulés comptés comme erreurs.
- Corrections : voir D-043. Tests locaux : `pnpm check` (298 unitaires), `pnpm test:db`,
  E2E Chromium + Android 108 réussis, 2 ignorés volontairement.
- Deuxième CI (`6fd3ab6`) : qualité, build, base de données et gitleaks réussis ; 8 échecs E2E
  (Firefox : défi Basic Auth ; Safari : manifeste 401, contraste d'un bouton enfoncé et
  désactivé ; iPhone : débordement de 19 px sur `/lab`). Corrections : D-044. Une page de la
  boutique scannée à 393 px ne déborde nulle part. Incident local : un serveur de vérification
  resté actif servait un CSS périmé et faussait les tests ; arrêté, suite relancée : 108 réussis.
- Troisième CI (`8cfd49e`) : 4 jobs verts ; E2E 265 réussis, 4 échecs WebKit (manifeste 401 :
  le chargeur de manifeste de WebKit ne répond pas au défi Basic Auth). Correction : D-045.
- Quatrième CI (`144df08`) : **les 5 jobs réussis** (qualité, base de données, build, gitleaks,
  E2E). E2E : 269 réussis, 6 ignorés volontairement (outil du laboratoire testé sur un seul
  navigateur ; navigation clavier non testée sur mobile), sur Chromium, Firefox, WebKit, Android
  simulé et iPhone simulé. BL-02 (sauf Edge), BL-03 et BL-04 levés.

## Entrée 8 — Affectation des commandes (AD-03, D-046)

Date UTC : 2026-12-10 | Commit de départ : `b3da627`.

- Migration `20261210130000_order_assignment.sql` : axe d'historique `assignment`, écriture
  directe de `assigned_to` révoquée, `public.order_assign` et `public.order_assignees`,
  politique de lecture de l'historique excluant notes et affectations pour le client.
- Console : carte « Suivi » sur la fiche, colonne « Responsable » et filtre par responsable
  dans la liste, bloc « Suivi » sur le tableau de bord, libellés d'historique.
- Tests : `70_order_assignment` (20 assertions), `50_staff_console` mis à jour (écriture
  directe refusée), 3 tests d'intégration, 2 scénarios E2E × 2 navigateurs locaux.
- Résultats locaux : `pnpm check` (299 unitaires), `pnpm test:db` tout réussi (34 tests
  d'intégration), E2E Chromium + Android 112 réussis, 2 ignorés volontairement. Firefox, WebKit
  et iPhone : exécutés uniquement par la CI après envoi.
- Contrôle visuel à 1440, 1024 et 390 px : aucun débordement, aucune erreur console ; référence
  de commande empêchée de passer à la ligne dans le tableau.
- Cinquième CI (`840de9d`) : 4 jobs verts (base de données : 34 tests d'intégration) ; E2E
  278 réussis, 6 ignorés volontairement, 1 échec WebKit sur le test de stock existant, dû aux
  tests eux-mêmes : (1) analyse d'accessibilité pendant la transition de couleur d'un bouton,
  (2) même article partagé par tous les tests et les 5 navigateurs en parallèle (disponible
  modifié par une réservation concurrente). Corrections : attente de la fin des animations
  avant l'analyse, article dédié par navigateur pour le test de stock (`pickIsolatedSku`).
  Local : E2E 112 réussis, 2 ignorés volontairement.
- Sixième CI (`89eccb7`) : 4 jobs verts ; E2E 276 réussis, 2 instables, 1 échec, tous WebKit :
  attente d'animation rejetée (`AbortError`, transition interrompue) et préchargements RSC
  annulés signalés par WebKit comme exceptions de page. L'isolation du stock a fonctionné.
  Corrections : D-047. Local : `pnpm check` (301 unitaires), E2E 112 réussis, 2 ignorés.
- Septième CI (`44fa19f`) : **5 jobs verts**, E2E 277 réussis, 6 ignorés volontairement,
  2 réussis au second essai : contraste mesuré pendant une transition démarrée après le rendu
  observé (WebKit) ; bourrage d'identifiants validé sur le message de l'essai précédent
  (iPhone). Corrections : attente de stabilité du rendu (hors animations infinies) et attente
  de la réponse serveur à chaque essai (D-047). Local : 112 réussis ; console répétée 3 fois :
  102 réussis, aucun échec.
- Huitième CI (`3c86f8d`) : **5 jobs verts**, E2E 279 réussis, 6 ignorés volontairement,
  aucun test instable.

## Entrée 9 — Documents de commande (AD-05, D-048)

Date UTC : 2026-12-10 | Commit de départ : `3c86f8d`.

- Migration `20261210140000_order_documents.sql` : `order_documents` (immuable, RLS),
  numérotation `private.document_sequences`, `order_document_issue` / `order_document_void`,
  événements `document` masqués au client, paramètre `company.legal_identity` (NULL), purge de
  démonstration étendue.
- Rendu PDF serveur (pdfkit 0.21, nouvelle dépendance justifiée dans TECH_STACK) ; polices
  statiques générées par `scripts/documents/build_pdf_fonts.py` (fontTools 4.69 installé dans
  un environnement Python temporaire, hors projet) ; logo lu dans le lockup généré.
- Défaut trouvé au contrôle visuel : espaces fines des montants absentes de la police (carrés
  et coupures « 5 | 000 F CFA ») → conversion en espace insécable, test unitaire.
- Une première assertion de purge échouait pour une raison extérieure aux documents (des
  commandes non fictives des autres fichiers de test référencent des produits fictifs) ;
  remplacée par la vérification directe du garde-fou et du corps de la purge.
- Résultats locaux : `pnpm check` (308 unitaires), `pnpm audit --prod` sans vulnérabilité,
  `pnpm test:db` tout réussi (80 : 33 assertions ; 38 tests d'intégration), E2E Chromium +
  Android 116 réussis, 2 ignorés volontairement ; PDF et panneau contrôlés à l'œil (390 px).
- Neuvième CI (`7c2441e`) : **5 jobs verts**, E2E 289 réussis, 6 ignorés volontairement,
  aucun test instable.
- Projet Supabase `cis-tech-demo` : migrations `order_assignment` et `order_documents`
  appliquées par MCP (accord de Drifty du 2026-12-10). Vérifié en transaction annulée : accès
  refusés (42501) à un compte sans rôle, RLS et déclencheur présents. Audit de sécurité :
  4 nouvelles alertes voulues (RPC à contrôle de permission interne). Aucune donnée créée.

## Entrée 10 — Gestion du catalogue par l'équipe (AD-02, D-049)

Date UTC : 2026-12-10 | Commit de départ : `6699ecd`.

- Migration `20261211100000_catalog_admin.sql` : écriture directe fermée sur produits,
  variantes et coûts ; fonctions `catalog_product_create`, `catalog_product_update`,
  `catalog_product_set_status`, `catalog_variant_save`, `catalog_variant_set_cost` ; colonnes
  `products.version` et `products.staff_edited_fields` ; paramètre
  `catalog.real_edits_enabled` (faux).
- Console : `/admin/catalogue` (liste filtrable), `/admin/catalogue/nouveau`,
  `/admin/catalogue/[id]` (variantes et prix, coût et marge pour la direction, publication avec
  points à vérifier, provenance) ; entrée « Catalogue » dans la navigation.
- Boutique : badge « Produit fictif [DÉMO] » sur les cartes et la fiche ; mention de provenance
  qui ne présente plus comme relevé un champ modifié ; le Finder ignore les produits fictifs.
- Défauts trouvés et corrigés pendant le travail : `text[] || 'texte'` interprété comme un
  tableau (→ `array_append`) ; saisie « 12.5 » lue comme 125 F CFA (point refusé) ; débordement
  horizontal sur mobile de la fiche (grille sans `minmax(0,1fr)` et textes pour lecteurs d'écran
  positionnés hors du conteneur défilant).
- Test `10_access_control` mis à jour : l'éditeur ne peut plus créer un produit par écriture
  directe, il passe par `catalog_product_create`.
- Résultats locaux : `pnpm check` (324 unitaires, aucun secret), `pnpm audit --prod` sans
  vulnérabilité, `pnpm test:db` tout réussi (90 : 46 assertions ; 41 tests d'intégration),
  E2E Chromium + Android 120 réussis, 2 ignorés volontairement ; contrôle visuel à 1440 et
  390 px sans débordement ni erreur de console.
- Non appliqué au projet Supabase de démonstration (accord à demander).

## Entrée 11 — Recherche globale de la console (AD-01, D-050)

Date UTC : 2026-12-10 | Commit de départ : `fea0f1e`.

- `src/features/admin-search/` : règles partagées (raccourcis par permission, correspondance par
  début de mot sans accents, validation), recherche serveur réutilisant les listes commandes et
  catalogue sous l'identité de l'agent, Server Action `adminSearchAction` (règle `staffSearch`).
- `src/components/admin/command-palette.tsx` : palette Ctrl/Cmd+K et bouton « Recherche globale »
  (barre latérale, en-tête mobile), montée dans le layout de la console.
- Défauts trouvés et corrigés : Échap dans le champ non vide l'effaçait au lieu de fermer la
  palette ; « air » faisait remonter « Stock » (sous-chaîne de « inventaire ») ; le libellé
  « Rechercher… » entrait en collision avec le bouton « Rechercher » de la page Stock (renommé
  « Recherche globale »). Un test d'intégration supposait une commande préexistante : il crée
  désormais sa commande fictive.
- Résultats locaux : `pnpm check` (328 unitaires, aucun secret), `pnpm test:db` tout réussi
  (45 tests d'intégration), E2E Chromium + Android 126 réussis, 2 ignorés volontairement ;
  contrôle visuel à 1440 et 390 px sans erreur de console. Le débordement de 1 px mesuré sur
  `/admin` en 1440 px existait avant ce travail ; aucun élément ne dépasse (arrondi sub-pixel).
- Aucune migration ; rien à appliquer au projet Supabase de démonstration pour cette entrée.

## Entrée 12 — CI n°10, migration du catalogue sur Supabase, stabilité des tests

Date UTC : 2026-12-11 | Commit de départ : `c5992f2`.

- CI n°10 (commits `fea0f1e` et `c5992f2`) : 5 jobs verts (qualité 328 unitaires, base de
  données, build, gitleaks, E2E sur 5 navigateurs : 311 réussis, 6 ignorés volontairement), mais
  **3 tests instables** réussis au second essai : deux tests de la recherche globale et le test de
  stock sur Android. Cause : le test appuyait sur Ctrl+K ou cliquait avant l'hydratation de la
  page (gestionnaires React pas encore branchés), geste perdu sous la charge de la CI.
- Correction de la cause : la palette pose `data-ready` sur son dialogue une fois ses écouteurs
  branchés (après l'hydratation de toute la console) ; `loginAs` attend ce repère
  (`waitForConsole`), de même que les tests qui rechargent une page avant d'agir. Aucun délai
  arbitraire ni nouvel essai ajouté.
- Migration `catalog_admin` appliquée au projet Supabase de démonstration avec l'accord de
  l'utilisateur, vérifiée (droits, refus 42501, slug sans accents) dans une transaction annulée ;
  audit de sécurité : 5 alertes attendues (`docs/DATABASE_SCHEMA.md`). Les 23 migrations du dépôt
  y sont installées.
- Résultats locaux : `pnpm check` (328 unitaires, aucun secret), E2E Chromium + Android
  126 réussis, 2 ignorés volontairement. La confirmation multi-navigateurs viendra de la CI.

## Entrée 13 — CI n°11 verte, import du catalogue CSV/XLSX (AD-02, D-051)

Date UTC : 2026-12-11 | Commit de départ : `03fb9cb`.

- CI n°11 (commit `03fb9cb`) : 5 jobs verts, E2E sur 5 navigateurs **314 réussis, 6 ignorés
  volontairement, aucun test instable** (aucun second essai) ; durée ramenée de 5,5 à 3,5 min.
  La correction de l'hydratation (entrée 12) est confirmée sur Firefox, Safari et iPhone.
- Import du catalogue : migration `20261211120000_catalog_import.sql`, page
  `/admin/catalogue/import`, modèle CSV et rapport CSV par routes privées, lien « Importer »
  sur le catalogue et raccourci « Importer le catalogue » dans la recherche globale.
  Dépendances ajoutées : `read-excel-file` 9.3.25 et `fflate` 0.8.4 (MIT, audit sans
  vulnérabilité).
- Défauts trouvés et corrigés pendant le développement : « [DÉMO] Chargeur » et
  « [demo] chargeur » pris pour un conflit (la première écriture fait désormais foi) ; la purge
  de démonstration échouait si un produit fictif figurait dans une commande conservée (le
  produit est maintenant archivé ; anomalie notée lors de AD-05) ; directive ESLint inutile
  retirée ; tableau de l'aperçu défilant sans être focalisable (violation axe sur mobile,
  rendu focalisable et nommé) ; libellé « Mise à jours » ; colonne « Détail » hors écran sur
  mobile (cartes par ligne sous 640 px).
- Résultats locaux : `pnpm check` (342 unitaires, aucun secret), `pnpm test:db` (dont 27
  assertions `95_catalog_import`, 52 tests d'intégration dont 7 pour l'import avec un vrai
  classeur XLSX), E2E Chromium + Android **130 réussis, 2 ignorés volontairement**. Contrôle
  visuel 1440 et 390 px : aucun débordement, aucune erreur console.
- Commit `b8474a4` envoyé (accord de l'utilisateur). CI n°12 : qualité, base de données, build
  et gitleaks verts ; E2E 322 réussis, 6 ignorés, mais le nouveau test d'import échoue sur
  WebKit et iPhone (deux essais) : l'événement « download » n'est jamais émis par WebKit sous
  Linux, alors que la route renvoie bien `Content-Disposition: attachment`. Correction : le test
  lit l'adresse du lien et la récupère avec la session de la page (méthode déjà utilisée pour
  les PDF), en vérifiant aussi les en-têtes `attachment` et `no-store`. Aucun code applicatif
  modifié.
- Migration `catalog_import` installée sur le projet Supabase de démonstration (accord de
  l'utilisateur), vérifiée dans une transaction annulée ; audit : 3 alertes attendues
  (`docs/DATABASE_SCHEMA.md`). Les 24 migrations du dépôt y sont installées.

## Entrée 14 — CI n°13 verte, export du catalogue (AD-02, D-052)

Date UTC : 2026-12-11 | Commit de départ : `f8f474b`.

- CI n°13 (commit `f8f474b`) : 5 jobs verts, E2E sur 5 navigateurs **324 réussis, 6 ignorés
  volontairement, aucun test instable** : le test d'import passe sur WebKit et iPhone.
- Export CSV du catalogue : route privée `/admin/catalogue/export`, bouton « Exporter » qui
  reprend les filtres de la liste ; colonnes du modèle d'import puis colonnes en lecture seule
  selon les droits (stock, coût).
- Défaut corrigé à cette occasion : l'import gardait l'apostrophe ajoutée par l'export devant une
  cellule commençant par `= + - @` ; une description commençant par « - » aurait été modifiée par
  un aller-retour. L'import retire désormais cette apostrophe, et seulement celle-là.
- Résultats locaux : `pnpm check` (344 unitaires, aucun secret), `pnpm test:db` (57 tests
  d'intégration, dont 5 pour l'export avec un aller-retour sur tout le catalogue sans aucun
  changement), E2E Chromium + Android **132 réussis, 2 ignorés volontairement**. Contrôle visuel
  1440 et 390 px : aucun débordement, aucune erreur console.
- Aucune migration : rien à installer sur Supabase.

## Entrée 15 — CI n°14 verte, marques et codes-barres (AD-02, D-053)

Date UTC : 2026-12-11 | Commit de départ : `946bedc`.

- CI n°14 (commit `946bedc`) : 5 jobs verts, E2E sur 5 navigateurs **329 réussis, 6 ignorés
  volontairement, aucun test instable**.
- Marques : page `/admin/catalogue/marques` (création, renommage, désactivation), choix de la
  marque sur la fiche produit, ligne « Marque » en boutique seulement si elle est renseignée.
  Aucune marque pré-remplie : le site officiel n'en indique pas.
- Codes-barres : un par variante, GTIN vérifié (clé de contrôle) et unique, ou code interne
  EAN-13 de préfixe 20 généré par la base.
- Défaut de test corrigé : le bouton « Enregistrer la marque » est aussi désactivé pendant
  l'envoi, le test enchaînait donc avant le rafraîchissement et provoquait un conflit de
  version (comportement correct de l'application : refus et message). Le test attend désormais
  la fin de chaque action. Champ du nom de marque élargi (noms longs coupés en 1440 px).
- Résultats locaux : `pnpm check` (344 unitaires, aucun secret), `pnpm test:db` (28 nouvelles
  assertions SQL, 60 tests d'intégration dont 3 nouveaux), E2E Chromium + Android **134
  réussis, 2 ignorés volontairement**. Contrôle visuel 1440 et 390 px : aucun débordement,
  aucune erreur console.
- Migration `catalog_brands_barcodes` à installer sur le projet Supabase de démonstration
  (accord requis).

## Entrée 16 — CI n°15 verte, marques et codes-barres installés sur Supabase

Date UTC : 2026-12-11 | Commit de départ : `20ef1c4`.

- CI n°15 (commit `20ef1c4`) : 5 jobs verts, E2E sur 5 navigateurs **334 réussis, 6 ignorés
  volontairement, aucun test instable**.
- Migration `catalog_brands_barcodes` installée sur `cis-tech-demo` avec l'accord de
  l'utilisateur ; droits et refus vérifiés dans une transaction annulée, 3 alertes de l'audit de
  sécurité attendues (détail dans `DATABASE_SCHEMA.md`). 25 migrations sur 25 installées.

## Entrée 17 — Compatibilité appareils vérifiée (AD-02, ST-04, D-054)

Date UTC : 2026-12-11 | Commit de départ : `df987e8`.

- Console : panneau « Compatibilité appareils » sur la fiche produit (modèle, résultat,
  preuve obligatoire ; retrait = retour à « inconnu ») et page `/admin/catalogue/appareils`
  (création, renommage des modèles de l'équipe). Raccourcis « Marques » et « Appareils »
  ajoutés à la recherche globale.
- Boutique : « Modèles proposés » (déclaration du vendeur, inchangée) séparés de
  « Compatibilité vérifiée » (équipe, avec la preuve, « [DÉMO] fictive » si fictive). Le Finder
  et la recherche par appareil ignorent les vérifications fictives.
- Défauts corrigés en cours : espaces multiples conservés dans la preuve (réduits en base) ;
  libellé « Résultat » en double sur la fiche (renommé) ; mention « déclaration du vendeur »
  répétée deux fois dans la console.
- Résultats locaux : `pnpm check` (344 unitaires, aucun secret), `pnpm test:db` (28 nouvelles
  assertions SQL, 63 tests d'intégration dont 3 nouveaux), E2E Chromium + Android **136
  réussis, 2 ignorés volontairement**. Contrôle visuel 1440 et 390 px (page Appareils, panneau
  console, fiche publique) : aucun débordement, aucune erreur console.
- Migration `catalog_compatibility` à installer sur le projet Supabase de démonstration
  (accord requis).

## Entrée 18 — Compatibilité installée sur Supabase

Date UTC : 2026-12-11 | Commit de départ : `7740f98`.

- Migration `catalog_compatibility` installée sur `cis-tech-demo` à la demande de l'utilisateur
  (« Fait tous ce que tu dois faire », en réponse à la demande d'accord) ; droits et refus
  vérifiés dans une transaction annulée, 3 alertes attendues de l'audit de sécurité (détail dans
  `DATABASE_SCHEMA.md`). 26 migrations sur 26 installées.
- CI n°16 (commit `7740f98`, compatibilité) : 5 jobs verts, 339 tests de bout en bout réussis sur
  5 navigateurs, 6 ignorés volontairement, aucun test réussi seulement au second essai.

## Entrée 19 — Photos produits et miniatures (AD-02, D-055)

Date UTC : 2026-12-11 | Commit de départ : `7740f98`.

- Migration `20261211180000_catalog_media.sql` : table `media_objects` (WebP en base, RLS),
  `product_images` étendue (`is_demo`, miniature), fonctions `catalog_image_add`,
  `catalog_image_update` (texte, ordre), `catalog_image_delete` ; purge des photos fictives.
- Serveur : `src/features/catalog/media/process.ts` (sharp ajouté en dépendance directe) vérifie
  la signature, refuse SVG, animations, petites et trop grandes images, réencode en WebP sans
  métadonnées ; Server Actions limitées (`staffUpload`) ; route `/media/<uuid>.webp`.
- Console : panneau « Photos » sur la fiche (vignettes, texte alternatif, monter/descendre,
  supprimer, badge [DÉMO], envoi avec droit d'usage obligatoire). Boutique : légende
  « [DÉMO] Photo ajoutée en démonstration », provenance « photos » retirée des champs relevés.
- Défaut trouvé par l'E2E et corrigé à la cause : l'optimiseur d'images de Next relisait
  `/media` sans les identifiants de préproduction (401) ; les photos téléversées, déjà
  dimensionnées, sont servies directement (miniature pour les petites tailles). `/media` n'a pas
  été exclu de la protection de préproduction. Autres corrections : test d'intégration (champ
  d'erreur), libellés des vignettes au pluriel.
- Résultats locaux : `pnpm check` (351 unitaires, aucun secret, 427 fichiers), `pnpm test:db`
  (24 nouvelles assertions SQL, 66 tests d'intégration dont 3 nouveaux), E2E Chromium + Android
  **138 réussis, 2 ignorés volontairement**. Contrôle visuel 1440 et 390 px (panneau console,
  fiche publique) : aucun débordement, aucune erreur console.
- Non vérifié : Firefox, Safari et iPhone (CI après envoi) ; volume de la base avec de vraies
  photos nombreuses. Migration `catalog_media` à installer sur Supabase (accord requis).

## Entrée 20 — Photos installées sur Supabase

Date UTC : 2026-12-11 | Commit de départ : `5c29aa9`.

- L'utilisateur a donné une autorisation générale (« Ne me demande plus rien, tu as toutes les
  autorisations »). Elle ne lève pas les interdits du projet : aucun déploiement public, aucun
  contact, aucune modification du site officiel, aucune dépense.
- Migration `catalog_media` installée sur `cis-tech-demo` (27 migrations sur 27) ; refus vérifiés
  dans une transaction annulée, 3 alertes attendues de l'audit (détail dans `DATABASE_SCHEMA.md`).

## Entrée 21 — Connexion réelle de l'équipe avec double authentification (D-058)

- Supabase Auth branché pour la console hors démonstration : mot de passe puis code TOTP
  obligatoire (aal2). Proxy : rafraîchissement des cookies Supabase sur `/admin`.
- Test de bout en bout contre le **vrai projet Supabase** `cis-tech-demo` (compte fictif
  `test-mfa@demo.cis-tech.invalid`, supprimé ensuite) : mot de passe accepté → écran de double
  authentification ; `/admin` en aal1 → 307 vers la connexion ; inscription TOTP (QR + clé) ;
  code faux refusé (« Code incorrect ou expiré ») ; code juste → console ; reconnexion sans
  réinscription ; 0 erreur console.
- Défaut trouvé et corrigé : le QR code renvoyé par Supabase (SVG brut en data URI) faisait
  planter `next/image` ; il est ré-encodé en base64 côté serveur (4 tests unitaires).
- Risques notés : inscriptions publiques ouvertes sur le projet de démo, pas de codes de secours.

## Entrée 22 — Bascule en site public (D-059, D-060)

- Magasin de limitation de débit en base (D-059) : 10 assertions SQL (`99b_rate_limit`), test
  unitaire de la règle d'environnement.
- Textes « démonstration » (accueil, pied de page, À propos, fiche produit, panier, commande,
  menu mobile, métadonnées) affichés seulement si `DEMO_MODE=true` ; page À propos publique
  limitée aux annonces de CIS-TECH.
- Contrôles locaux : `pnpm check` (356 tests unitaires, aucun secret), `pnpm test:db` (66 tests
  d'intégration), E2E 138 réussis, 2 ignorés comme avant.
- Commandes réelles toujours désactivées côté serveur : aucune commande ne peut être enregistrée
  sur le site public tant que CIS-TECH n'a pas fourni son équipe et son numéro de réception.

## Entrée 23 — Commandes « Signal », menu plein écran, cache catalogue (D-061, D-062)

- Compteurs de produits retirés (accueil, boutique, collections, menus, À propos).
- Boutons, puces et listes déroulantes redessinés ; menu mobile plein écran animé ;
  méga-menu « Boutique » animé (transform/opacity seulement).
- Cache des lectures publiques du catalogue (60 s, invalidé par la console et les commandes) ;
  Motion retiré du chargement de toutes les pages publiques.
- Contrôles : `pnpm check` (356 tests unitaires), `pnpm test:db` (66 tests d'intégration),
  E2E 138 réussis, 2 ignorés comme avant ; captures 1440 px et Pixel 7 vérifiées.
- Incident de test : un serveur de développement lancé à la main occupait le port des E2E et
  faussait 7 tests de restriction d'accès ; arrêté, la suite complète passe.
