# Inventaire du dépôt à la reprise (09/12/2026)

- Branche `main`, 2 commits (`87646a5` Phase 0, `d9a100b` Phase 0.1), arbre propre. Aucun remote.
- Node 22.23.5, pnpm 10.28.0 ; lockfile présent ; versions inchangées (voir `docs/TECH_STACK.md`).
- 9 migrations (`supabase/migrations/20261209100000…100800`) conservées ; seed `[DÉMO]`.
- Tests : 14 fichiers Vitest (226 tests), 2 fichiers SQL (70 assertions) + concurrence, 2 fichiers E2E.
- Socle : proxy (Basic Auth + CSP à nonce), env Zod, mode démo serveur, RBAC 18 permissions / 5 rôles,
  limitation de débit (mémoire / Redis REST), logo vectoriel, tokens, primitives, `/lab`.
- Écarts avec le dossier maître relevés à l'inspection :
  - commandes : un seul statut (`order_status`) au lieu de trois axes → migration additionnelle (D-029) ;
  - stock : pas d'`in_transit` ni de quarantaine → migration additionnelle ;
  - rôles : pas de rôle livreur ni gestionnaire distinct → à ajouter (SE-02) ;
  - aucune table d'observation de source, compatibilité, paniers, outbox/jobs, CMS, IA → à créer
    au moment où chaque fonctionnalité est implémentée ;
  - seed : catégories et produits fictifs inventés en phase 0 → remplacés par le catalogue observé
    pour les produits ; les fixtures transactionnelles restent `[DÉMO]`.
