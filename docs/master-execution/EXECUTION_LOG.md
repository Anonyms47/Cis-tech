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
