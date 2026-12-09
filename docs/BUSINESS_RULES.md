# Règles métier — connues et inconnues

> Principe : **ne rien inventer**. Toute règle inconnue est paramétrable et vide par défaut.

## Connues (issues du brief)

- Marché : Sénégal, principalement Dakar. Langue : français. Devise : XOF, affichée « F CFA ».
- Fuseau : Africa/Dakar (UTC+0, sans heure d'été).
- Achat **sans compte obligatoire** ; commande assistée par **WhatsApp** ; **paiement à la livraison**.
- Wave et Orange Money : à intégrer **uniquement** après confirmation des comptes marchands.
- La livraison gratuite ne s'applique **pas** nécessairement à toutes les zones.

## Inconnues (à obtenir auprès de CIS-TECH)

| Sujet                                           | Paramètre prévu                        | État                                 |
| ----------------------------------------------- | -------------------------------------- | ------------------------------------ |
| Catalogue réel, prix, stocks, caractéristiques  | tables catalogue                       | Aucune donnée réelle                 |
| Zones, quartiers, tarifs et délais de livraison | `delivery_zones`                       | Inconnus (zones de démo fictives)    |
| Seuil de livraison gratuite                     | `commerce.free_delivery_threshold_xof` | NULL                                 |
| Montant minimum de commande                     | `commerce.min_order_xof`               | NULL                                 |
| Seuil « stock limité »                          | `inventory.low_stock_threshold`        | NULL                                 |
| Paiement à la livraison actif / conditions      | `payments.cash_on_delivery_enabled`    | NULL                                 |
| Numéro WhatsApp officiel                        | `contact.whatsapp_e164`                | NULL — ignoré en démo                |
| Politique de retour (délai, conditions)         | `returns.window_days`                  | NULL                                 |
| Garanties par produit                           | `products.warranty_months`             | NULL                                 |
| Durée de réservation du stock                   | `orders.reservation_ttl_minutes`       | NULL                                 |
| Règles de promotions (cumul, arrondi des %)     | `promotions`                           | Stockage seul                        |
| Cycle de vie et transitions de commande         | `order_status`                         | Statuts proposés, transitions libres |
| Organisation de l'équipe et rôles               | `roles`                                | 5 rôles proposés                     |
| Nombre de lieux de stockage                     | `inventory_levels`                     | Hypothèse : un seul                  |
| Facturation / mentions légales / TVA            | —                                      | Inconnues                            |
| Conservation des données personnelles           | —                                      | À définir (CDP Sénégal)              |
