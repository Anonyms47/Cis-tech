-- =====================================================================
-- CIS-TECH · 0010 · Extensions d'énumérations (dossier maître v1.0)
-- Fichier isolé : ALTER TYPE … ADD VALUE ne doit pas être suivi, dans la même
-- transaction, d'une utilisation de la nouvelle valeur. Aucune valeur n'est
-- utilisée ici. Les migrations 0001–0009 restent inchangées.
-- =====================================================================

-- Canaux de vente (spécification 07, AD-03 : vente rapide multicanale).
alter type public.order_channel add value if not exists 'phone';
alter type public.order_channel add value if not exists 'instagram';
alter type public.order_channel add value if not exists 'tiktok';
alter type public.order_channel add value if not exists 'physical';
alter type public.order_channel add value if not exists 'other';

-- Moyens de paiement (spécification 05, CO-04). Wave / Orange Money existent déjà et
-- restent désactivés tant qu'aucun compte marchand n'est confirmé.
alter type public.payment_method add value if not exists 'cash';
alter type public.payment_method add value if not exists 'bank_transfer';

-- Mouvements de stock (spécification 05, CO-03).
alter type public.stock_movement_reason add value if not exists 'reservation';
alter type public.stock_movement_reason add value if not exists 'release';
alter type public.stock_movement_reason add value if not exists 'shipment';
alter type public.stock_movement_reason add value if not exists 'delivery';
alter type public.stock_movement_reason add value if not exists 'delivery_failed';
alter type public.stock_movement_reason add value if not exists 'return_inspected';
alter type public.stock_movement_reason add value if not exists 'quarantine';
alter type public.stock_movement_reason add value if not exists 'physical_sale';
