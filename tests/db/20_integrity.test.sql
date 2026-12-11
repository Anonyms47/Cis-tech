-- =====================================================================
-- Tests d'intégration : intégrité commerciale, stocks, audit, démonstration
-- =====================================================================
\set owner '''00000000-0000-4000-8000-000000000001'''

-- Montants XOF : entiers bornés, totaux cohérents.
select tests.assert_fails($$select '10.5'::public.amount_xof$$, '22P02', 'montant non entier refusé (entrée texte/JSON de l''API)');
-- Piège documenté (docs/DATABASE_SCHEMA.md) : un cast numeric → bigint ARRONDIT sans erreur.
select tests.assert((select 10.5::public.amount_xof = 11), 'cast numeric→bigint arrondi : interdit dans le code (documenté)');
select tests.assert_fails($$select (-1)::public.amount_xof$$, '23514', 'montant négatif refusé');
select tests.assert_fails(
  $$insert into public.orders (customer_id, contact_name, contact_phone, delivery_address, subtotal_xof, discount_xof, delivery_fee_xof, total_xof)
    values ('10000000-0000-4000-8000-00000000000a', 'A', '+221770000001', '{}', 10000, 0, 1000, 9000)$$,
  '23514', 'total incohérent refusé (sous-total − remise + livraison)');
select tests.assert_fails(
  $$insert into public.orders (customer_id, contact_name, contact_phone, delivery_address, subtotal_xof, discount_xof, total_xof)
    values ('10000000-0000-4000-8000-00000000000a', 'A', '+221770000001', '{}', 10000, 20000, 0)$$,
  '23514', 'remise supérieure au sous-total refusée');
select tests.assert_fails(
  $$update public.product_variants set compare_at_price_xof = 1 where sku = 'DEMO-EAR-001'$$,
  '23514', 'prix barré inférieur au prix courant refusé (fausse promotion)');
select tests.assert_fails($$insert into public.customers (full_name, phone) values ('X', '771234567')$$,
  '23514', 'téléphone non E.164 refusé');
-- D-057 : une zone active peut avoir un tarif inconnu (« à confirmer », jamais 0 implicite) ;
-- un tarif négatif reste refusé par le domaine amount_xof.
select tests.assert_fails($$update public.delivery_zones set fee_xof = -1 where slug = 'demo-zone-a'$$,
  '23514', 'tarif de zone négatif refusé');

-- Copie figée des prix de commande.
update public.product_variants set price_xof = 99999 where sku = 'DEMO-PWR-001';
select tests.assert(
  (select unit_price_xof = 20000 and line_total_xof = 20000 from public.order_items where sku = 'DEMO-PWR-001'),
  'la ligne de commande conserve le prix d''origine après changement de catalogue');
select tests.assert_fails($$update public.order_items set unit_price_xof = 1$$, '42501', 'lignes de commande immuables');
select tests.assert_fails(
  $$update public.orders set total_xof = 1, subtotal_xof = 1 where id = '20000000-0000-4000-8000-00000000000b'$$,
  '42501', 'montants de commande figés');
select tests.assert((select order_number ~ '^CT-\d{4}-\d{6}$' from public.orders limit 1), 'numéro de commande lisible');

-- Historique des statuts : les états ne changent que par order_transition (0013).
select tests.assert_fails($$update public.orders set status = 'confirmed' where id = '20000000-0000-4000-8000-00000000000b'$$,
  '42501', 'statut historique non modifiable directement');
select tests.assert_fails($$update public.orders set commercial_status = 'confirmed' where id = '20000000-0000-4000-8000-00000000000b'$$,
  '42501', 'axe commercial non modifiable hors order_transition');
begin;
select tests.login(null, 'service_role');
set local role service_role;
select public.order_transition('20000000-0000-4000-8000-00000000000b', 'commercial', 'confirmed',
  (select version from public.orders where id = '20000000-0000-4000-8000-00000000000b'), null);
commit;
select tests.assert(
  (select count(*) = 2 from public.order_status_history where order_id = '20000000-0000-4000-8000-00000000000b'),
  'historique des statuts alimenté automatiquement');

-- Stocks (rôle serveur).
begin;
select tests.login(null, 'service_role');
set local role service_role;
select tests.assert(
  public.apply_stock_movement((select id from public.product_variants where sku = 'DEMO-EAR-001'), 5, 'purchase_receipt') = 15,
  'réception de stock journalisée (10 + 5 = 15)');
select tests.assert_fails(
  $$select public.apply_stock_movement((select id from public.product_variants where sku = 'DEMO-EAR-001'), -100, 'damage', 'casse constatée')$$,
  '23514', 'stock négatif impossible');
select tests.assert_fails(
  $$select public.apply_stock_movement((select id from public.product_variants where sku = 'DEMO-EAR-001'), -1, 'damage')$$,
  '22023', 'correction de stock sans motif refusée');
select tests.assert_fails(
  $$select public.apply_stock_movement((select id from public.product_variants where sku = 'DEMO-EAR-001'), -1, 'shipment', 'contournement')$$,
  '22023', 'mouvement du moteur de commande interdit en ajustement manuel');
select tests.assert(private.reserve_stock((select id from public.product_variants where sku = 'DEMO-EAR-001'), 15),
  'réservation du disponible complet');
select tests.assert(not private.reserve_stock((select id from public.product_variants where sku = 'DEMO-EAR-001'), 1),
  'réservation au-delà du disponible refusée (anti-survente)');
select tests.assert_fails(
  $$select public.apply_stock_movement((select id from public.product_variants where sku = 'DEMO-EAR-001'), -1, 'damage', 'casse constatée')$$,
  '23514', 'impossible de retirer du stock déjà réservé');
select tests.assert_fails(
  $$select private.release_stock((select id from public.product_variants where sku = 'DEMO-EAR-001'), 16)$$,
  '23514', 'libération excédentaire refusée');
select tests.assert_fails(
  $$select private.reserve_stock((select id from public.product_variants where sku = 'DEMO-EAR-001'), 0)$$,
  '22023', 'quantité nulle refusée');
commit;
-- Réception + réservation journalisées ; les tentatives refusées ne laissent aucune trace.
select tests.assert((select count(*) = 2 from public.stock_movements m join public.product_variants v on v.id = m.variant_id where v.sku = 'DEMO-EAR-001'),
  'réception et réservation journalisées (échecs annulés)');
select tests.assert_fails($$update public.stock_movements set note = 'x'$$, '42501', 'journal de stock en ajout seul');

-- Audit.
select tests.assert(
  (select count(*) >= 1 from public.audit_log where table_name = 'product_variants' and action = 'UPDATE'
     and 'price_xof' = any (changed_fields) and new_data ->> 'price_xof' = '99999'),
  'changement de prix audité avec valeurs');
select tests.assert(
  (select bool_and(old_data is null and new_data is null) from public.audit_log where table_name in ('orders', 'customers')),
  'tables à données personnelles : audit sans valeurs');
select tests.assert(
  (select count(*) >= 1 from public.audit_log where table_name = 'inventory_levels'),
  'variations de stock auditées');

-- Purge de démonstration.
select count(*) as categories_before from public.categories \gset
select count(*) as observed_before from public.products p join public.product_sources s on s.product_id = p.id \gset
begin;
select tests.login(null, 'service_role');
set local role service_role;
select private.purge_demo_data();
commit;
select tests.assert((select count(*) = 0 from public.products where is_demo), 'purge : produits fictifs supprimés');
select tests.assert((select count(*) = 0 from public.orders where is_demo), 'purge : commandes fictives supprimées');
select tests.assert((select count(*) = 0 from public.delivery_zones where is_demo), 'purge : zones fictives supprimées');
select tests.assert((select count(*) = 1 from public.products where slug = 'brouillon-test'), 'purge : données non fictives conservées');
select tests.assert((select count(*) = :categories_before from public.categories), 'purge : référentiel conservé');
select tests.assert(:observed_before > 0 and (select count(*) = :observed_before from public.products p join public.product_sources s on s.product_id = p.id),
  'purge : catalogue observé conservé');
select tests.assert((select count(*) = 0 from public.inventory_levels where is_demo), 'purge : stocks fictifs supprimés');
