-- =====================================================================
-- Moteur de commande (0013) : création idempotente, transitions, stock.
-- Données de test propres à ce fichier (produit [TEST] isolé).
-- =====================================================================
\set owner '''00000000-0000-4000-8000-000000000001'''

insert into public.products (slug, name, status, published_at, is_demo)
values ('test-moteur', '[TEST] Produit moteur', 'active', now(), true);
insert into public.product_variants (product_id, sku, name, price_xof, is_default)
select id, 'TEST-ENG-001', 'Standard', 5000, true from public.products where slug = 'test-moteur';
insert into public.inventory_levels (variant_id, on_hand, is_demo)
select id, 3, true from public.product_variants where sku = 'TEST-ENG-001';
insert into public.variant_costs (variant_id, cost_price_xof, is_demo)
select id, 3000, true from public.product_variants where sku = 'TEST-ENG-001';

create temporary table t (k text primary key, v text);
grant all on t to service_role, authenticated, anon;

create function pg_temp.payload(p_qty integer, p_expected bigint default null) returns jsonb
language sql as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'lines', jsonb_build_array(jsonb_build_object(
      'variant_id', (select id from public.product_variants where sku = 'TEST-ENG-001'), 'quantity', p_qty)),
    'contact', jsonb_build_object('name', '[DÉMO] Client test', 'phone', '+221770000099'),
    'delivery', jsonb_build_object('district', 'Plateau', 'landmark', 'Repère fictif'),
    'payment_method', 'cash_on_delivery',
    'expected_subtotal_xof', p_expected));
$$;

-- ---------------------------------------------------------------------
-- Création
-- ---------------------------------------------------------------------
begin;
select tests.login(null, 'anon');
set local role anon;
select tests.assert_fails(
  $$select private.place_order(pg_temp.payload(1), 'cle-anonyme-0000000001', repeat('a', 64), true)$$,
  '42501', 'création de commande refusée hors serveur');
commit;

begin;
select tests.login(null, 'service_role');
set local role service_role;
insert into t select 'o1', private.place_order(pg_temp.payload(2, 10000), 'cle-commande-0000000001', repeat('a', 64), true)::text;
commit;
select tests.assert((select (v::jsonb ->> 'total_xof')::int = 10000 and (v::jsonb ->> 'replayed')::boolean = false from t where k = 'o1'),
  'total recalculé en base (2 × 5 000)');
select tests.assert((select delivery_fee_status = 'to_confirm' and delivery_fee_xof = 0 from public.orders
  where id = (select (v::jsonb ->> 'order_id')::uuid from t where k = 'o1')),
  'frais de livraison inconnus marqués « à confirmer », jamais gratuits implicitement');
select tests.assert((select commercial_status = 'request' and is_demo from public.orders
  where id = (select (v::jsonb ->> 'order_id')::uuid from t where k = 'o1')),
  'commande créée en demande, marquée démonstration');
select tests.assert((select reserved = 0 from public.inventory_levels il join public.product_variants v on v.id = il.variant_id
  where v.sku = 'TEST-ENG-001'), 'une demande ne réserve pas le stock');
select tests.assert((select unit_cost_xof = 3000 from public.order_item_costs c join public.order_items i on i.id = c.order_item_id
  where i.sku = 'TEST-ENG-001'), 'coût unitaire figé séparément');

begin;
select tests.login(null, 'service_role');
set local role service_role;
insert into t select 'o1-replay', private.place_order(pg_temp.payload(2, 10000), 'cle-commande-0000000001', repeat('a', 64), true)::text;
select tests.assert_fails(
  $$select private.place_order(pg_temp.payload(3), 'cle-commande-0000000001', repeat('b', 64), true)$$,
  'P0001', 'même clé, contenu modifié : nouvelle confirmation exigée');
select tests.assert_fails(
  $$select private.place_order(pg_temp.payload(1, 4000), 'cle-commande-0000000002', repeat('c', 64), true)$$,
  'P0001', 'prix modifié depuis l''affichage : nouvelle confirmation exigée');
select tests.assert_fails(
  $$select private.place_order(pg_temp.payload(0), 'cle-commande-0000000003', repeat('d', 64), true)$$,
  '22023', 'quantité nulle refusée');
select tests.assert_fails(
  $$select private.place_order(jsonb_set(pg_temp.payload(1), '{delivery,zone_id}', '"00000000-0000-4000-8000-0000000000ff"'), 'cle-commande-0000000004', repeat('e', 64), true)$$,
  'P0001', 'zone de livraison inexistante refusée');
commit;
select tests.assert((select v::jsonb ->> 'order_id' from t where k = 'o1-replay') = (select v::jsonb ->> 'order_id' from t where k = 'o1')
  and (select (v::jsonb ->> 'replayed')::boolean from t where k = 'o1-replay'),
  'rejeu (double clic, réseau) : même commande, aucun doublon');
select tests.assert((select count(*) = 1 from public.orders where idempotency_key like 'cle-commande-%'),
  'une seule commande créée malgré rejeux et refus');

-- ---------------------------------------------------------------------
-- Transitions et stock
-- ---------------------------------------------------------------------
create function pg_temp.o1() returns uuid language sql as $$ select (v::jsonb ->> 'order_id')::uuid from t where k = 'o1' $$;
create function pg_temp.ver() returns integer language sql as $$ select version from public.orders where id = pg_temp.o1() $$;
create function pg_temp.lvl() returns text language sql as $$
  select format('%s/%s/%s/%s/%s', on_hand, reserved, available, in_transit, quarantine)
  from public.inventory_levels il join public.product_variants v on v.id = il.variant_id where v.sku = 'TEST-ENG-001' $$;
grant execute on all functions in schema pg_temp to service_role, authenticated;

begin;
select tests.login('00000000-0000-4000-8000-0000000000aa');
set local role authenticated;
select tests.assert_fails($$select public.order_transition(pg_temp.o1(), 'commercial', 'confirmed', 1)$$,
  '42501', 'transition refusée sans permission (client authentifié)');
commit;

begin;
select tests.login(null, 'service_role');
set local role service_role;
select tests.assert_fails($$select public.order_transition(pg_temp.o1(), 'fulfillment', 'preparing', pg_temp.ver())$$,
  'P0001', 'préparation impossible avant confirmation');
select tests.assert_fails($$select public.order_transition(pg_temp.o1(), 'commercial', 'confirmed', pg_temp.ver() - 1)$$,
  'P0001', 'version périmée refusée (concurrence optimiste)');
select public.order_transition(pg_temp.o1(), 'commercial', 'confirmed', pg_temp.ver());
select tests.assert(pg_temp.lvl() = '3/2/1/0/0', 'confirmation : réservation atomique (dispo 3 → 1)');
select tests.assert_fails($$select public.order_transition(pg_temp.o1(), 'commercial', 'confirmed', pg_temp.ver())$$,
  'P0001', 'double confirmation refusée');
select tests.assert_fails($$select public.order_transition(pg_temp.o1(), 'fulfillment', 'shipped', pg_temp.ver())$$,
  'P0001', 'expédition sans préparation refusée');
select public.order_transition(pg_temp.o1(), 'fulfillment', 'preparing', pg_temp.ver());
select public.order_transition(pg_temp.o1(), 'fulfillment', 'ready', pg_temp.ver());
select public.order_transition(pg_temp.o1(), 'fulfillment', 'shipped', pg_temp.ver());
select tests.assert(pg_temp.lvl() = '1/0/1/2/0', 'expédition : physique −2, réservé −2, transit +2, disponible inchangé');
select tests.assert_fails($$select public.order_transition(pg_temp.o1(), 'commercial', 'cancelled', pg_temp.ver(), 'client injoignable')$$,
  'P0001', 'annulation après expédition refusée (procédure de retour)');
select tests.assert_fails($$select public.order_transition(pg_temp.o1(), 'fulfillment', 'failed', pg_temp.ver())$$,
  '22023', 'échec de livraison sans motif refusé');
select public.order_transition(pg_temp.o1(), 'fulfillment', 'failed', pg_temp.ver(), 'Client absent');
select tests.assert(pg_temp.lvl() = '1/0/1/2/0', 'échec de livraison : reste en transit');
select public.order_transition(pg_temp.o1(), 'fulfillment', 'shipped', pg_temp.ver());
select public.order_transition(pg_temp.o1(), 'fulfillment', 'delivered', pg_temp.ver());
select tests.assert(pg_temp.lvl() = '1/0/1/0/0', 'livraison : transit −2, aucune seconde sortie du stock');
select tests.assert_fails($$select public.order_transition(pg_temp.o1(), 'commercial', 'closed', pg_temp.ver())$$,
  'P0001', 'clôture impossible tant que le paiement n''est pas réglé');
select public.order_transition(pg_temp.o1(), 'payment', 'paid', pg_temp.ver());
select public.order_transition(pg_temp.o1(), 'commercial', 'closed', pg_temp.ver());
select tests.assert((select status = 'delivered' and closed_at is not null from public.orders where id = pg_temp.o1()),
  'clôture après livraison et paiement ; statut historique dérivé');
select tests.assert((select count(*) = 10 from public.order_events where order_id = pg_temp.o1()),
  'historique : création + 9 transitions');
commit;

-- Annulation avant expédition : libération exacte.
begin;
select tests.login(null, 'service_role');
set local role service_role;
insert into t select 'o2', private.place_order(pg_temp.payload(1), 'cle-commande-0000000010', repeat('f', 64), true)::text;
select public.order_transition((select (v::jsonb ->> 'order_id')::uuid from t where k = 'o2'), 'commercial', 'confirmed', 1);
select tests.assert(pg_temp.lvl() = '1/1/0/0/0', 'seconde commande : dernière unité réservée');
insert into t select 'o3', private.place_order(pg_temp.payload(1), 'cle-commande-0000000011', repeat('0', 64), true)::text;
select tests.assert_fails($$select public.order_transition((select (v::jsonb ->> 'order_id')::uuid from t where k = 'o3'), 'commercial', 'confirmed', 1)$$,
  'P0001', 'confirmation refusée si stock insuffisant (aucune survente)');
select public.order_transition((select (v::jsonb ->> 'order_id')::uuid from t where k = 'o2'), 'commercial', 'cancelled', 2, 'Client a renoncé');
select tests.assert(pg_temp.lvl() = '1/0/1/0/0', 'annulation avant expédition : réservation libérée');
commit;

-- Retour client : quarantaine puis contrôle.
begin;
select tests.login(null, 'service_role');
set local role service_role;
select tests.assert_fails($$select public.order_transition(pg_temp.o1(), 'fulfillment', 'returning', pg_temp.ver())$$,
  '22023', 'retour sans motif refusé');
select public.order_transition(pg_temp.o1(), 'fulfillment', 'returning', pg_temp.ver(), 'Produit défectueux');
select public.order_transition(pg_temp.o1(), 'fulfillment', 'returned', pg_temp.ver());
select tests.assert(pg_temp.lvl() = '1/0/1/0/2', 'retour reçu : en quarantaine, hors stock vendable');
select public.inspect_quarantine((select id from public.product_variants where sku = 'TEST-ENG-001'), 1, true, 'Testé conforme', 'inspection-test-000001');
select public.inspect_quarantine((select id from public.product_variants where sku = 'TEST-ENG-001'), 1, false, 'Écran cassé', 'inspection-test-000002');
select public.inspect_quarantine((select id from public.product_variants where sku = 'TEST-ENG-001'), 1, false, 'Écran cassé', 'inspection-test-000002');
select tests.assert(pg_temp.lvl() = '2/0/2/0/0', 'contrôle : 1 réintégré, 1 rebuté ; rejeu sans double effet');
commit;

-- ---------------------------------------------------------------------
-- Confidentialité
-- ---------------------------------------------------------------------
begin;
select tests.login(:owner);
set local role authenticated;
select tests.assert((select count(*) > 0 from public.order_item_costs), 'direction : coûts lisibles (margins.view)');
commit;
begin;
select tests.login('00000000-0000-4000-8000-0000000000aa');
set local role authenticated;
select tests.assert((select count(*) = 0 from public.order_item_costs), 'utilisateur sans droit : aucun coût visible');
select tests.assert((select count(*) = 0 from public.order_events), 'utilisateur sans droit : aucun historique d''autrui');
commit;
select tests.assert_fails($$update public.order_events set reason = 'x'$$, '42501', 'historique de commande en ajout seul');
