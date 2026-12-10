-- =====================================================================
-- Console d'équipe (20261210100000) : adaptateur de démonstration, contexte d'agent,
-- ajustement de stock idempotent. Identités et produits fictifs propres à ce fichier.
-- =====================================================================
\set demo_mgr  '''50000000-0000-4000-8000-000000000001'''
\set demo_sup  '''50000000-0000-4000-8000-000000000002'''
\set demo_off  '''50000000-0000-4000-8000-000000000003'''
\set real_mgr  '''50000000-0000-4000-8000-000000000004'''

insert into auth.users (id, email) values
  (:demo_mgr, 'gestion-test@demo.cis-tech.invalid'),
  (:demo_sup, 'support-test@demo.cis-tech.invalid'),
  (:demo_off, 'inactif-test@demo.cis-tech.invalid'),
  (:real_mgr, 'gestion@exemple-reel.test');
insert into public.staff_members (user_id, role_code, is_active) values
  (:demo_mgr, 'manager', true), (:demo_sup, 'support', true),
  (:demo_off, 'manager', false), (:real_mgr, 'manager', true);

insert into public.products (slug, name, status, published_at, is_demo)
values ('test-console', '[TEST] Produit console', 'active', now(), true);
insert into public.product_variants (product_id, sku, name, price_xof, is_default)
select id, 'TEST-CONSOLE-001', 'Standard', 5000, true from public.products where slug = 'test-console';
insert into public.inventory_levels (variant_id, on_hand, reserved, is_demo)
select id, 5, 2, true from public.product_variants where sku = 'TEST-CONSOLE-001';

\set cust '''50000000-0000-4000-8000-0000000000c1'''
insert into auth.users (id, email) values (:cust, 'client-console@test.invalid');
insert into public.customers (id, user_id, full_name, phone, is_demo)
values ('50000000-0000-4000-8000-0000000000c2', :cust, '[TEST] Client console', '+221770000077', true);
insert into public.orders (id, customer_id, contact_name, contact_phone, delivery_address, subtotal_xof, total_xof, is_demo)
values ('50000000-0000-4000-8000-0000000000d1', '50000000-0000-4000-8000-0000000000c2',
        '[TEST] Client console', '+221770000077', '{}', 5000, 5000, true);

create function pg_temp.v() returns uuid language sql as
$$ select id from public.product_variants where sku = 'TEST-CONSOLE-001' $$;

-- ---------------------------------------------------------------------
-- Adaptateur de démonstration
-- ---------------------------------------------------------------------
begin;
select tests.login(null, 'service_role');
set local role service_role;
select tests.assert(private.demo_staff_lookup(' Gestion-Test@demo.cis-tech.INVALID ') = :demo_mgr,
  'compte fictif actif résolu (casse et espaces ignorés)');
select tests.assert(private.demo_staff_lookup('inactif-test@demo.cis-tech.invalid') is null,
  'compte fictif désactivé non résolu');
select tests.assert(private.demo_staff_lookup('gestion@exemple-reel.test') is null,
  'compte hors domaine de démonstration jamais résolu par le mot de passe de démo');
select tests.assert(private.demo_staff_lookup('%@demo.cis-tech.invalid') is null,
  'aucun joker accepté');
commit;

begin;
select tests.login(null, 'anon');
set local role anon;
select tests.assert_fails($$select private.demo_staff_lookup('gestion-test@demo.cis-tech.invalid')$$,
  '42501', 'recherche de compte refusée au visiteur');
commit;
begin;
select tests.login(:demo_mgr);
set local role authenticated;
select tests.assert_fails($$select private.demo_staff_lookup('gestion-test@demo.cis-tech.invalid')$$,
  '42501', 'recherche de compte refusée à un agent connecté');
commit;

-- ---------------------------------------------------------------------
-- Contexte d'agent
-- ---------------------------------------------------------------------
begin;
select tests.login(:demo_mgr);
set local role authenticated;
select tests.assert((select role_code = 'manager' and 'inventory.adjust' = any(permissions)
                       and not ('users.manage' = any(permissions)) from public.staff_context()),
  'contexte du gestionnaire : rôle et permissions relus en base');
select tests.assert((select count(*) = 1 from public.staff_context()), 'une seule fiche : la sienne');
commit;
begin;
select tests.login(:demo_off);
set local role authenticated;
select tests.assert((select count(*) = 0 from public.staff_context()), 'agent désactivé : aucun contexte');
commit;
begin;
select tests.login(null, 'anon');
set local role anon;
select tests.assert_fails($$select * from public.staff_context()$$, '42501', 'contexte refusé au visiteur');
commit;

-- ---------------------------------------------------------------------
-- Ajustement de stock
-- ---------------------------------------------------------------------
begin;
select tests.login(:demo_sup);
set local role authenticated;
select tests.assert_fails($$select public.adjust_stock(pg_temp.v(), 3, 'purchase_receipt', 'Réception', 'test-console-sup-000001')$$,
  '42501', 'service client : ajustement refusé');
commit;

begin;
select tests.login(:demo_mgr);
set local role authenticated;
select tests.assert(
  (public.adjust_stock(pg_temp.v(), 4, 'purchase_receipt', 'Réception fournisseur [TEST]', 'test-console-recv-00001') ->> 'on_hand')::int = 9,
  'réception : 5 + 4 = 9');
select tests.assert(
  (public.adjust_stock(pg_temp.v(), 4, 'purchase_receipt', 'Réception fournisseur [TEST]', 'test-console-recv-00001') ->> 'on_hand')::int = 9,
  'rejeu de la même clé : aucun double effet');
select tests.assert(
  (select count(*) = 1 from public.stock_movements where idempotency_key = 'manual:test-console-recv-00001'
     and actor_id = :demo_mgr),
  'un seul mouvement journalisé, attribué à l''agent');
select tests.assert_fails($$select public.adjust_stock(pg_temp.v(), -8, 'damage', 'Casse', 'test-console-casse-0001')$$,
  'P0001', 'sortie supérieure au disponible (9 - 2 réservés) refusée');
select tests.assert(
  (public.adjust_stock(pg_temp.v(), -7, 'damage', 'Casse constatée [TEST]', 'test-console-casse-0002') ->> 'available')::int = 0,
  'sortie égale au disponible acceptée, réservé intact');
select tests.assert_fails($$select public.adjust_stock(pg_temp.v(), 1, 'adjustment', '  ', 'test-console-note-00001')$$,
  '22023', 'motif obligatoire');
select tests.assert_fails($$select public.adjust_stock(pg_temp.v(), -1, 'purchase_receipt', 'x', 'test-console-sens-00001')$$,
  '22023', 'réception négative refusée');
select tests.assert_fails($$select public.adjust_stock(pg_temp.v(), 1, 'damage', 'x', 'test-console-sens-00002')$$,
  '22023', 'casse positive refusée');
select tests.assert_fails($$select public.adjust_stock(pg_temp.v(), 1, 'reservation', 'x', 'test-console-moteur-001')$$,
  '22023', 'mouvement du moteur de commande refusé');
select tests.assert_fails($$select public.adjust_stock(pg_temp.v(), 0, 'adjustment', 'x', 'test-console-zero-00001')$$,
  '22023', 'mouvement nul refusé');
select tests.assert_fails($$select public.adjust_stock(pg_temp.v(), 1, 'adjustment', 'x', 'court')$$,
  '22023', 'clé d''idempotence trop courte refusée');
commit;

begin;
select tests.login(:demo_off);
set local role authenticated;
select tests.assert_fails($$select public.adjust_stock(pg_temp.v(), 1, 'adjustment', 'x', 'test-console-inactif-01')$$,
  '42501', 'agent désactivé : ajustement refusé');
commit;

-- ---------------------------------------------------------------------
-- Commandes : écritures directes restreintes, notes internes, affectation
-- ---------------------------------------------------------------------
begin;
select tests.login(:demo_mgr);
set local role authenticated;
select tests.assert_fails($$update public.orders set order_number = 'CT-2026-999999' where id = '50000000-0000-4000-8000-0000000000d1'$$,
  '42501', 'numéro de commande non modifiable directement');
select tests.assert_fails($$update public.orders set contact_phone = '+221770000000' where id = '50000000-0000-4000-8000-0000000000d1'$$,
  '42501', 'coordonnées figées non modifiables directement');
select tests.assert_fails($$update public.orders set internal_note = 'x' where id = '50000000-0000-4000-8000-0000000000d1'$$,
  '42501', 'colonne internal_note fermée (lisible par le client) : notes dans le journal');
update public.orders set assigned_to = :demo_sup where id = '50000000-0000-4000-8000-0000000000d1';
select tests.assert((select assigned_to = :demo_sup from public.orders where id = '50000000-0000-4000-8000-0000000000d1'),
  'affectation à un membre actif');
select tests.assert_fails($$update public.orders set assigned_to = '50000000-0000-4000-8000-0000000000c1' where id = '50000000-0000-4000-8000-0000000000d1'$$,
  '23514', 'affectation à un client refusée');
select tests.assert(public.order_add_note('50000000-0000-4000-8000-0000000000d1', '  Client injoignable [TEST]  ') > 0,
  'note interne ajoutée');
select tests.assert((select reason = 'Client injoignable [TEST]' and actor_id = :demo_mgr from public.order_events
                     where order_id = '50000000-0000-4000-8000-0000000000d1' and axis = 'note'),
  'note horodatée, nettoyée et attribuée');
select tests.assert_fails($$select public.order_add_note('50000000-0000-4000-8000-0000000000d1', '   ')$$,
  '22023', 'note vide refusée');
commit;

begin;
select tests.login(:demo_sup);
set local role authenticated;
select tests.assert_fails($$select public.order_add_note('50000000-0000-4000-8000-0000000000d1', 'x')$$,
  '42501', 'service client (lecture seule) : note refusée');
commit;

begin;
select tests.login(:cust);
set local role authenticated;
select tests.assert((select count(*) = 1 from public.orders where id = '50000000-0000-4000-8000-0000000000d1'),
  'client : voit sa commande');
select tests.assert((select count(*) = 0 from public.order_events where axis = 'note'),
  'client : notes internes invisibles');
select tests.assert_fails($$update public.orders set internal_note = 'x' where id = '50000000-0000-4000-8000-0000000000d1'$$,
  '42501', 'client : note interne non modifiable');
select tests.assert((select internal_note is null from public.orders where id = '50000000-0000-4000-8000-0000000000d1'),
  'client : aucune note interne exposée dans sa commande');
commit;
