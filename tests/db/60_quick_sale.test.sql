-- =====================================================================
-- Vente rapide (20261210110000) : même moteur que la boutique, droits, rejeu,
-- stock, marquage démonstration. Identités et produits fictifs propres à ce fichier.
-- =====================================================================
\set op   '''60000000-0000-4000-8000-000000000001'''
\set sup  '''60000000-0000-4000-8000-000000000002'''

insert into auth.users (id, email) values
  (:op, 'commandes-qs@demo.cis-tech.invalid'), (:sup, 'support-qs@demo.cis-tech.invalid');
insert into public.staff_members (user_id, role_code, is_active) values
  (:op, 'order_operator', true), (:sup, 'support', true);

insert into public.products (slug, name, status, published_at, is_demo)
values ('test-vente-rapide', '[TEST] Produit vente rapide', 'active', now(), true);
insert into public.product_variants (product_id, sku, name, price_xof, is_default)
select id, 'TEST-QS-001', 'Standard', 7500, true from public.products where slug = 'test-vente-rapide';
insert into public.inventory_levels (variant_id, on_hand, reserved, is_demo)
select id, 4, 0, true from public.product_variants where sku = 'TEST-QS-001';

create function pg_temp.v() returns uuid language sql as
$$ select id from public.product_variants where sku = 'TEST-QS-001' $$;
create function pg_temp.sale(p_qty integer, p_payment text, p_channel text default 'physical',
                             p_extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object(
    'lines', jsonb_build_array(jsonb_build_object('variant_id', pg_temp.v(), 'quantity', p_qty)),
    'contact', jsonb_build_object('name', '[TEST] Client comptoir', 'phone', '+221770000088'),
    'channel', p_channel, 'payment_method', p_payment) || p_extra
$$;
create function pg_temp.stock() returns text language sql as
$$ select on_hand || '/' || reserved from public.inventory_levels where variant_id = pg_temp.v() $$;

-- ---------------------------------------------------------------------
-- Droits
-- ---------------------------------------------------------------------
begin;
select tests.login(:sup);
set local role authenticated;
select tests.assert_fails($$select public.quick_sale(pg_temp.sale(1, 'cash'), 'qs-test-support-0001', 'immediate', true)$$,
  '42501', 'support (sans orders.manage) : vente rapide refusée');
commit;
begin;
select tests.login(null, 'anon');
set local role anon;
select tests.assert_fails($$select public.quick_sale(pg_temp.sale(1, 'cash'), 'qs-test-anon-000001', 'immediate', true)$$,
  '42501', 'visiteur : vente rapide refusée');
commit;

-- ---------------------------------------------------------------------
-- Remise immédiate au comptoir
-- ---------------------------------------------------------------------
begin;
select tests.login(:op);
set local role authenticated;
create temp table r1 on commit drop as
  select public.quick_sale(pg_temp.sale(2, 'cash', 'physical', '{"unit_price_xof": 1, "source": "storefront"}'),
                           'qs-test-immediate-0001', 'immediate', true) as r;
select tests.assert((select r ->> 'commercial' = 'closed' and r ->> 'fulfillment' = 'delivered'
                       and r ->> 'payment' = 'paid' from r1),
  'remise immédiate : commande livrée, payée, clôturée');
select tests.assert((select (r ->> 'total_xof')::bigint = 15000 from r1),
  'prix relu en base (7 500 × 2), prix fourni ignoré');
select tests.assert((select (r ->> 'is_demo')::boolean from r1), 'paramètre non activé : vente marquée fictive');
select tests.assert(pg_temp.stock() = '2/0', 'stock physique décrémenté, rien ne reste réservé');
commit;

begin;
select tests.login(null, 'service_role');
set local role service_role;
select tests.assert((select source = 'quick_sale' and channel = 'physical' and is_demo
                       from public.orders where idempotency_key = 'quick:qs-test-immediate-0001'),
  'source forcée à quick_sale (valeur fournie ignorée), canal conservé');
select tests.assert((select delivery_fee_status = 'not_applicable' and delivery_fee_xof = 0 and version = 8
                       from public.orders where idempotency_key = 'quick:qs-test-immediate-0001'),
  'remise au comptoir : livraison sans objet ; 7 transitions versionnées');
select tests.assert((select count(*) = 7 from public.order_events e join public.orders o on o.id = e.order_id
                      where o.idempotency_key = 'quick:qs-test-immediate-0001' and e.actor_id = :op),
  'chaque étape (confirmation, paiement, 4 étapes de remise, clôture) attribuée à l''agent');
commit;

-- Rejeu (double clic) : même commande, aucun nouvel effet de stock.
begin;
select tests.login(:op);
set local role authenticated;
select tests.assert((select (public.quick_sale(pg_temp.sale(2, 'cash', 'physical', '{"unit_price_xof": 1, "source": "storefront"}'),
                                               'qs-test-immediate-0001', 'immediate', true) ->> 'replayed')::boolean),
  'même clé, même contenu : rejeu');
select tests.assert(pg_temp.stock() = '2/0', 'rejeu sans effet de stock');
select tests.assert_fails($$select public.quick_sale(pg_temp.sale(1, 'cash'), 'qs-test-immediate-0001', 'immediate', true)$$,
  'P0001', 'même clé, contenu modifié : refusé');
commit;

-- ---------------------------------------------------------------------
-- Vente à livrer
-- ---------------------------------------------------------------------
begin;
select tests.login(:op);
set local role authenticated;
create temp table r2 on commit drop as
  select public.quick_sale(pg_temp.sale(1, 'cash_on_delivery', 'whatsapp'), 'qs-test-delivery-00001', 'delivery', false) as r;
select tests.assert((select r ->> 'commercial' = 'confirmed' and r ->> 'fulfillment' = 'unprepared'
                       and r ->> 'payment' = 'unpaid' from r2),
  'vente à livrer : confirmée, à préparer, non payée');
select tests.assert(pg_temp.stock() = '2/1', 'vente à livrer : stock réservé');
commit;

-- ---------------------------------------------------------------------
-- Refus
-- ---------------------------------------------------------------------
begin;
select tests.login(:op);
set local role authenticated;
select tests.assert_fails($$select public.quick_sale(pg_temp.sale(1, 'cash_on_delivery'), 'qs-test-refus-cod-001', 'immediate', true)$$,
  'P0001', 'remise immédiate payée « à la livraison » : refusée');
select tests.assert_fails($$select public.quick_sale(pg_temp.sale(1, 'cash'), 'qs-test-refus-unpaid1', 'immediate', false)$$,
  'P0001', 'remise immédiate sans paiement reçu : refusée');
select tests.assert_fails($$select public.quick_sale(pg_temp.sale(1, 'cash_on_delivery'), 'qs-test-refus-codpaid', 'delivery', true)$$,
  'P0001', 'paiement à la livraison déclaré déjà encaissé : refusé');
select tests.assert_fails($$select public.quick_sale(pg_temp.sale(1, 'cash', 'fax'), 'qs-test-refus-canal01', 'immediate', true)$$,
  '22023', 'canal inconnu : refusé');
select tests.assert_fails($$select public.quick_sale(pg_temp.sale(1, 'cash'), 'qs-test-refus-remise1', 'teleport', true)$$,
  '22023', 'mode de remise inconnu : refusé');
select tests.assert_fails($$select public.quick_sale(pg_temp.sale(2, 'cash'), 'qs-test-refus-stock01', 'immediate', true)$$,
  'P0001', 'disponible insuffisant (1) pour 2 : refusé');
select tests.assert(pg_temp.stock() = '2/1', 'refus : aucun effet de stock');
select tests.assert((select count(*) = 0 from public.orders where idempotency_key like 'quick:qs-test-refus-%'),
  'refus : aucune commande créée (transaction annulée)');
commit;

-- ---------------------------------------------------------------------
-- Paramètre « ventes réelles » : seul un réglage explicite lève le marquage fictif.
-- ---------------------------------------------------------------------
begin;
select tests.login(null, 'service_role');
update public.settings set value = 'true' where key = 'orders.real_orders_enabled';
commit;
begin;
select tests.login(:op);
set local role authenticated;
select tests.assert(not (public.quick_sale(pg_temp.sale(1, 'wave', 'phone'), 'qs-test-reel-000001', 'delivery', true) ->> 'is_demo')::boolean,
  'paramètre activé : vente non fictive');
commit;
begin;
select tests.login(null, 'service_role');
update public.settings set value = 'false' where key = 'orders.real_orders_enabled';
commit;
