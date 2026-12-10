-- =====================================================================
-- Affectation des commandes (20261210130000) : droits, personnes affectables,
-- verrou de version, historique, idempotence, commandes terminées, confidentialité.
-- Identités et produit fictifs propres à ce fichier.
-- =====================================================================
\set op1  '''70000000-0000-4000-8000-000000000001'''
\set op2  '''70000000-0000-4000-8000-000000000002'''
\set sup  '''70000000-0000-4000-8000-000000000003'''
\set cat  '''70000000-0000-4000-8000-000000000004'''
\set off  '''70000000-0000-4000-8000-000000000005'''

insert into auth.users (id, email) values
  (:op1, 'op1-aff@demo.cis-tech.invalid'), (:op2, 'op2-aff@demo.cis-tech.invalid'),
  (:sup, 'sup-aff@demo.cis-tech.invalid'), (:cat, 'cat-aff@demo.cis-tech.invalid'),
  (:off, 'off-aff@demo.cis-tech.invalid');
insert into public.staff_members (user_id, role_code, is_active) values
  (:op1, 'order_operator', true), (:op2, 'order_operator', true), (:sup, 'support', true),
  (:cat, 'catalog_editor', true), (:off, 'order_operator', false);
update public.profiles set display_name = '[TEST] Opérateur 2' where id = :op2;

insert into public.products (slug, name, status, published_at, is_demo)
values ('test-affectation', '[TEST] Produit affectation', 'active', now(), true);
insert into public.product_variants (product_id, sku, name, price_xof, is_default)
select id, 'TEST-AFF-001', 'Standard', 5000, true from public.products where slug = 'test-affectation';
insert into public.inventory_levels (variant_id, on_hand, reserved, is_demo)
select id, 10, 0, true from public.product_variants where sku = 'TEST-AFF-001';

create function pg_temp.sale(p_key text, p_handover text, p_paid boolean, p_payment text) returns uuid
language sql as $$
  select (public.quick_sale(jsonb_build_object(
    'lines', jsonb_build_array(jsonb_build_object(
      'variant_id', (select id from public.product_variants where sku = 'TEST-AFF-001'), 'quantity', 1)),
    'contact', jsonb_build_object('name', '[TEST] Client affectation', 'phone', '+221770000077'),
    'channel', 'phone', 'payment_method', p_payment), p_key, p_handover, p_paid) ->> 'order_id')::uuid
$$;
create function pg_temp.ver(p_id uuid) returns integer language sql as
$$ select version from public.orders where id = p_id $$;

-- Deux commandes : une à livrer (affectable), une remise au comptoir (clôturée).
begin;
select tests.login(:op1);
set local role authenticated;
create table pg_temp.ids as select
  pg_temp.sale('aff-test-open-000001', 'delivery', false, 'cash_on_delivery') as open_id,
  pg_temp.sale('aff-test-closed-00001', 'immediate', true, 'cash') as closed_id;
commit;
-- Table de travail du test : lisible par les rôles simulés (anon compris).
grant select on pg_temp.ids to public;
create function pg_temp.open_id() returns uuid language sql as $$ select open_id from pg_temp.ids $$;
create function pg_temp.closed_id() returns uuid language sql as $$ select closed_id from pg_temp.ids $$;

-- ---------------------------------------------------------------------
-- Personnes affectables
-- ---------------------------------------------------------------------
begin;
select tests.login(:op1);
set local role authenticated;
select tests.assert(
  (select count(*) = 2 from public.order_assignees() where user_id in (:op1, :op2)),
  'affectables : opérateurs actifs listés');
select tests.assert(
  (select count(*) = 0 from public.order_assignees() where user_id in (:sup, :cat, :off)),
  'affectables : ni service client, ni catalogue, ni compte désactivé');
select tests.assert(
  (select display_name = '[TEST] Opérateur 2' from public.order_assignees() where user_id = :op2),
  'affectables : nom affiché');
select tests.assert((select count(*) = 0 from public.staff_members where user_id <> :op1),
  'affectables : la table de l''équipe reste fermée à un opérateur');
commit;

begin;
select tests.login(:cat);
set local role authenticated;
select tests.assert_fails($$select * from public.order_assignees()$$, '42501',
  'catalogue (sans orders.read) : liste des affectables refusée');
commit;

-- ---------------------------------------------------------------------
-- Droits
-- ---------------------------------------------------------------------
begin;
select tests.login(:sup);
set local role authenticated;
select tests.assert_fails(
  format($$select public.order_assign(%L, %L, %s)$$, pg_temp.open_id(), :op1, pg_temp.ver(pg_temp.open_id())),
  '42501', 'service client : affectation refusée');
commit;

begin;
select tests.login(null, 'anon');
set local role anon;
select tests.assert_fails(
  format($$select public.order_assign(%L, %L, 1)$$, pg_temp.open_id(), :op1),
  '42501', 'visiteur : affectation refusée');
commit;

begin;
select tests.login(:op1);
set local role authenticated;
select tests.assert_fails(
  format($$update public.orders set assigned_to = %L where id = %L$$, :op1, pg_temp.open_id()),
  '42501', 'écriture directe de assigned_to refusée (fonction obligatoire)');
commit;

-- ---------------------------------------------------------------------
-- Affectation, verrou de version, idempotence, historique
-- ---------------------------------------------------------------------
begin;
select tests.login(:op1);
set local role authenticated;
create temp table v0 on commit drop as select pg_temp.ver(pg_temp.open_id()) as v;
create temp table a1 on commit drop as
  select public.order_assign(pg_temp.open_id(), :op2, (select v from v0)) as r;
select tests.assert((select (r ->> 'changed')::boolean and (r ->> 'version')::int = (select v from v0) + 1 from a1),
  'affectation : appliquée, version incrémentée');
select tests.assert((select assigned_to = :op2 from public.orders where id = pg_temp.open_id()),
  'affectation : enregistrée');
select tests.assert((select count(*) = 1 from public.order_events
                     where order_id = pg_temp.open_id() and axis = 'assignment'
                       and from_value = 'none' and to_value = :op2::text and actor_id = :op1),
  'affectation : événement attribué à l''agent');

-- Même demande rejouée (double clic) : aucun nouvel effet.
select tests.assert(
  not (public.order_assign(pg_temp.open_id(), :op2, pg_temp.ver(pg_temp.open_id())) ->> 'changed')::boolean,
  'rejeu : aucun changement');
select tests.assert((select count(*) = 1 from public.order_events
                     where order_id = pg_temp.open_id() and axis = 'assignment'),
  'rejeu : pas de second événement');

-- Onglet resté sur l'ancienne version.
select tests.assert_fails(
  format($$select public.order_assign(%L, %L, %s)$$, pg_temp.open_id(), :op1, (select v from v0)),
  'P0001', 'version périmée : refusée (aucun écrasement)');

-- Personne non affectable.
select tests.assert_fails(
  format($$select public.order_assign(%L, %L, %s)$$, pg_temp.open_id(), :sup, pg_temp.ver(pg_temp.open_id())),
  '23514', 'service client : non affectable');
select tests.assert_fails(
  format($$select public.order_assign(%L, %L, %s)$$, pg_temp.open_id(), :off, pg_temp.ver(pg_temp.open_id())),
  '23514', 'compte désactivé : non affectable');

-- Désaffectation.
select tests.assert(
  (public.order_assign(pg_temp.open_id(), null, pg_temp.ver(pg_temp.open_id())) ->> 'assigned_to') is null,
  'désaffectation : appliquée');
select tests.assert((select count(*) = 1 from public.order_events
                     where order_id = pg_temp.open_id() and axis = 'assignment' and to_value = 'none'),
  'désaffectation : tracée');

-- Commande terminée.
select tests.assert_fails(
  format($$select public.order_assign(%L, %L, %s)$$, pg_temp.closed_id(), :op1, pg_temp.ver(pg_temp.closed_id())),
  'P0001', 'commande clôturée : non affectable');
commit;

-- ---------------------------------------------------------------------
-- Confidentialité : le client ne voit pas les événements d'affectation
-- ---------------------------------------------------------------------
select tests.assert(
  (select count(*) = 0 from pg_policy
   where polrelid = 'public.order_events'::regclass and polname = 'order_events_read'
     and pg_get_expr(polqual, polrelid) not like '%assignment%'),
  'lecture client : axe assignment exclu par la politique');
