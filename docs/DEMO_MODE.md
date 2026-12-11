# Mode démonstration

Le site est une **proposition non officielle**. Isolation appliquée à plusieurs niveaux :

| Exigence                                      | Implémentation                                                                                                                                                                                                                                                         | Niveau             |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Identifiable comme non officiel               | `DemoBanner` rendu serveur sur toutes les pages ; titre « Démonstration non officielle »                                                                                                                                                                               | UI (non masquable) |
| Accès restreint                               | `src/proxy.ts` Basic Auth (temps constant), obligatoire en preview, sur **tous** les chemins (pages, API, fichiers statiques, marque, optimiseur d'images)                                                                                                             | Serveur            |
| Non indexé                                    | `X-Robots-Tag`, meta `robots noindex`, `robots.txt Disallow: /`, pas de sitemap                                                                                                                                                                                        | Serveur            |
| Commandes / paiements / notifications simulés | `assertRealOperationAllowed()` / `requireRealOperation()` ; invariants d'environnement                                                                                                                                                                                 | Serveur            |
| WhatsApp                                      | `resolveOrderWhatsAppNumber()` : en démo, uniquement `DEMO_WHATSAPP_NUMBER` (E.164 validé), sinon désactivé ; le numéro réel de CIS-TECH n'est stocké nulle part                                                                                                       | Serveur            |
| Abus                                          | Limitation de débit sur les actions (refus en cas de panne du store pour commande et authentification)                                                                                                                                                                 | Serveur            |
| Données fictives identifiées                  | `is_demo`, préfixe « [DÉMO] », `Price fictitious`                                                                                                                                                                                                                      | Base + UI          |
| Catalogue de l'équipe                         | Paramètre `catalog.real_edits_enabled` (faux) : produits et coûts créés dans la console marqués `is_demo`, badge « Produit fictif [DÉMO] » en boutique, exclus du Finder, effacés par la purge ; un champ relevé puis modifié n'est plus présenté comme relevé (D-049) | Base + UI          |
| Import du catalogue                           | Mêmes fonctions que la console : produits importés créés en brouillon, `is_demo`, badge « Produit fictif [DÉMO] » ; lots marqués `is_demo` et effacés par `purge_demo_data()`                                                                                          |
| Compatibilité appareils                       | Vérifications et modèles créés par l'équipe marqués `is_demo`, « [DÉMO] fictive » sur la fiche, exclus du Finder et de la recherche par appareil, purgés ; déclarations relevées sur le site officiel non modifiables (D-054)                                          | Base + UI          |
| Photos produits                               | Photos téléversées marquées `is_demo`, légende « [DÉMO] Photo ajoutée en démonstration » sur la fiche, photos relevées non modifiables, octets supprimés par la purge (D-055)                                                                                          | Base + UI          |
| Marques                                       | Marques créées dans la console marquées `is_demo`, affichées « [DÉMO] fictive » en boutique ; la purge détache les produits puis les supprime (D-053)                                                                                                                  | Base + UI          |
| Réinitialisation                              | `supabase db reset` (local) ; `select private.purge_demo_data();` (service_role)                                                                                                                                                                                       | Base               |

Un bouton masqué n'est **pas** une sécurité : chaque action à effet réel doit appeler
`requireRealOperation()` côté serveur (tests unitaires dédiés, y compris en cas de drapeau
forcé en mémoire).

## Procédure de réinitialisation (préproduction)

1. Sauvegarde : `pnpm exec supabase db dump --linked -f backup.sql`.
2. Purge : exécuter `select private.purge_demo_data();` avec la clé serveur.
3. Rechargement : réappliquer `supabase/seed.sql`.

## Comptes d'équipe fictifs (phase 7)

Cinq comptes `[DÉMO]` existent dans `scripts/db/dev-fixtures.sql`, tous sur le domaine
réservé `@demo.cis-tech.invalid` (qui ne peut recevoir aucun courriel) : `direction` (owner),
`gestion` (manager), `catalogue` (catalog_editor), `commandes` (order_operator),
`service-client` (support). Le mot de passe commun est lu dans `DEMO_STAFF_PASSWORD`
(`.env.local`, jamais versionné) ; sans lui, la connexion de démonstration est indisponible.
Aucun compte réel ne peut être ouvert par ce mécanisme. Les commandes visibles dans la
console proviennent de `supabase/seeds/30_demo_orders.sql` (clients et téléphones fictifs
`+2217700001NN`) et se purgent avec les autres données `is_demo`.
