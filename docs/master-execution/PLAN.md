# Plan de travail traçable

Ordre imposé par le Master Prompt (§4). Chaque phase : inspecter → concevoir → implémenter
verticalement (UI + logique + données + permissions + tests) → contrôles réels → corriger →
documenter. Aucun dossier ni composant vide pour simuler une progression.

## Choix d'exécution structurants (consignés dans `docs/DECISIONS.md`)

| ID    | Choix                                                                                                                                                                                                                                    | Raison                                                                                                                                   |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| D-026 | Accès aux données côté serveur par **connexion PostgreSQL directe** (`DATABASE_URL`), en endossant le rôle `anon` / `authenticated` et les claims JWT **par transaction** : les politiques RLS existantes s'appliquent à chaque requête. | Aucune pile Supabase locale (pas de Docker). Même code contre le pooler Supabase réel. Pas de `service_role` pour servir un utilisateur. |
| D-027 | Base locale persistante de développement (`pnpm db:dev …`) : PostgreSQL 16 + stub Supabase + migrations + import catalogue + fixtures `[DÉMO]`.                                                                                          | Démonstration exécutable localement ; reproductible ; réinitialisable.                                                                   |
| D-028 | Authentification par **adaptateur** : Supabase Auth quand configuré ; en local/démo, comptes d'équipe fictifs dans `auth.users` (stub), mot de passe haché (scrypt) fourni par variable d'environnement, session signée HttpOnly.        | Aucune authentification réelle disponible ; aucun mot de passe codé en dur ; même modèle d'identité (`auth.uid()`) pour RLS.             |
| D-029 | Commandes : trois axes d'état indépendants (`commercial`, `fulfillment`, `payment`) par **migration additionnelle** ; stock `on_hand` / `reserved` / `in_transit` / `quarantine` (modèle documenté dans `BUSINESS_RULES.md`).            | Spécification 05 (CO-02, CO-03) ; les 9 migrations d'origine restent intactes.                                                           |
| D-030 | Catalogue réel = enregistrements observés sur le site officiel (`data/catalog/`), importés avec provenance ; transactions, stocks et coûts de démonstration **séparés** et marqués `[DÉMO]`.                                             | Spécification 04 (ST-02) : ne jamais mélanger catalogue sourcé et données fictives.                                                      |

## Phases

| Phase | Contenu                                                                               | Statut       | Gate                                                                                |
| ----- | ------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------- |
| 0.1   | Corrections socle (rapport 0.1)                                                       | RÉUSSI\*     | \*Branchement de la limitation de débit poursuivi endpoint par endpoint             |
| 3     | Extraction catalogue public (anticipée : prérequis de toutes les pages)               | EN_COURS     | Extraction + normalisation faites ; import base, recherche à faire                  |
| 1     | Identité, tokens, primitives, laboratoire                                             | EN_COURS     | Tokens, logo, primitives de base faits en 0.1 ; primitives interactives à compléter |
| 2     | Routes, navigation responsive, composants réels                                       | NON_COMMENCÉ |                                                                                     |
| 4     | Boutique complète                                                                     | NON_COMMENCÉ |                                                                                     |
| 5     | Smart shopping                                                                        | NON_COMMENCÉ |                                                                                     |
| 6     | Transactions, livraison, paiement simulé                                              | NON_COMMENCÉ |                                                                                     |
| 7     | Administration, vente rapide, SAV, stocks, fournisseurs                               | NON_COMMENCÉ |                                                                                     |
| 8     | Finance, reporting, insights                                                          | NON_COMMENCÉ |                                                                                     |
| 9     | CMS, marketing, communications, automatisations                                       | NON_COMMENCÉ |                                                                                     |
| 10    | CIS AI, Knowledge, Training Center, Copilot (fournisseur non autorisé : mode secours) | NON_COMMENCÉ |                                                                                     |
| 11    | Motion signature, responsive, polish                                                  | NON_COMMENCÉ |                                                                                     |
| 12    | Recette, sécurité, audit                                                              | NON_COMMENCÉ |                                                                                     |
| 13    | Dossier de démonstration privée et transfert                                          | NON_COMMENCÉ | Aucun déploiement sans autorisation                                                 |

La phase 3 est exécutée avant les phases 1–2 dans sa partie « collecte » : les compositions
de la boutique dépendent des produits, photos et prix réels (spécification 04 : ne pas afficher
de section vide ni de faux best-seller).

## Point de reprise

Voir la dernière entrée de [`EXECUTION_LOG.md`](EXECUTION_LOG.md).
