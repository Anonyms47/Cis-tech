# Mode démonstration

Le site est une **proposition non officielle**. Isolation appliquée à plusieurs niveaux :

| Exigence                                      | Implémentation                                                                                                                                                   | Niveau             |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Identifiable comme non officiel               | `DemoBanner` rendu serveur sur toutes les pages ; titre « Démonstration non officielle »                                                                         | UI (non masquable) |
| Accès restreint                               | `src/proxy.ts` Basic Auth (temps constant), obligatoire en preview, sur **tous** les chemins (pages, API, fichiers statiques, marque, optimiseur d'images)       | Serveur            |
| Non indexé                                    | `X-Robots-Tag`, meta `robots noindex`, `robots.txt Disallow: /`, pas de sitemap                                                                                  | Serveur            |
| Commandes / paiements / notifications simulés | `assertRealOperationAllowed()` / `requireRealOperation()` ; invariants d'environnement                                                                           | Serveur            |
| WhatsApp                                      | `resolveOrderWhatsAppNumber()` : en démo, uniquement `DEMO_WHATSAPP_NUMBER` (E.164 validé), sinon désactivé ; le numéro réel de CIS-TECH n'est stocké nulle part | Serveur            |
| Abus                                          | Limitation de débit sur les actions (refus en cas de panne du store pour commande et authentification)                                                           | Serveur            |
| Données fictives identifiées                  | `is_demo`, préfixe « [DÉMO] », `Price fictitious`                                                                                                                | Base + UI          |
| Réinitialisation                              | `supabase db reset` (local) ; `select private.purge_demo_data();` (service_role)                                                                                 | Base               |

Un bouton masqué n'est **pas** une sécurité : chaque action à effet réel doit appeler
`requireRealOperation()` côté serveur (tests unitaires dédiés, y compris en cas de drapeau
forcé en mémoire).

## Procédure de réinitialisation (préproduction)

1. Sauvegarde : `pnpm exec supabase db dump --linked -f backup.sql`.
2. Purge : exécuter `select private.purge_demo_data();` avec la clé serveur.
3. Rechargement : réappliquer `supabase/seed.sql`.
