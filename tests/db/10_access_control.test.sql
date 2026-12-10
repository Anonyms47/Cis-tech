-- =====================================================================
-- Tests d'intégration : contrôle d'accès (RLS) et anti-escalade
-- Identités fictives.
-- =====================================================================
\set owner     '''00000000-0000-4000-8000-000000000001'''
\set editor    '''00000000-0000-4000-8000-000000000002'''
\set cust_a    '''00000000-0000-4000-8000-00000000000a'''
\set cust_b    '''00000000-0000-4000-8000-00000000000b'''

-- ---- Données de test (superutilisateur) ----
insert into auth.users (id, email) values
  (:owner, 'owner@test.invalid'), (:editor, 'editor@test.invalid'),
  (:cust_a, 'a@test.invalid'), (:cust_b, 'b@test.invalid');
insert into public.staff_members (user_id, role_code) values (:owner, 'owner'), (:editor, 'catalog_editor');
insert into public.customers (id, user_id, full_name, phone, is_demo) values
  ('10000000-0000-4000-8000-00000000000a', :cust_a, 'Client A (test)', '+221770000001', true),
  ('10000000-0000-4000-8000-00000000000b', :cust_b, 'Client B (test)', '+221770000002', true);
insert into public.orders (id, customer_id, contact_name, contact_phone, delivery_address, subtotal_xof, total_xof, is_demo) values
  ('20000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-00000000000a', 'A', '+221770000001', '{}', 10000, 10000, true),
  ('20000000-0000-4000-8000-00000000000b', '10000000-0000-4000-8000-00000000000b', 'B', '+221770000002', '{}', 20000, 20000, true);
insert into public.order_items (order_id, variant_id, product_name, variant_name, sku, unit_price_xof, quantity)
select '20000000-0000-4000-8000-00000000000b', id, 'Produit', 'Standard', sku, price_xof, 1
from public.product_variants where sku = 'DEMO-PWR-001';
insert into public.products (slug, name, status) values ('brouillon-test', 'Brouillon (test)', 'draft');
insert into public.product_variants (product_id, sku, price_xof)
select id, 'TEST-DRAFT-001', 5000 from public.products where slug = 'brouillon-test';
insert into public.variant_costs (variant_id, cost_price_xof)
select id, 4000 from public.product_variants where sku = 'DEMO-EAR-001';

select tests.assert((select count(*) = 4 from public.profiles), 'un profil est créé pour chaque compte');

-- Références calculées avec les droits complets (catalogue observé + fixtures).
select count(*) as active_products from public.products where status = 'active' \gset
select count(*) as visible_variants from public.product_variants v join public.products p on p.id = v.product_id
  where v.status = 'active' and p.status = 'active' \gset
select count(*) as all_products from public.products \gset
select count(*) as all_costs from public.variant_costs \gset
select tests.assert(:active_products > 2 and (select count(*) > 0 from public.products where status = 'draft'),
  'jeu de test : produits publiés et brouillons présents');

-- ---- Visiteur anonyme ----
begin;
set local role anon;
select tests.assert((select count(*) = :active_products from public.products), 'anon : seuls les produits publiés sont visibles');
select tests.assert((select count(*) = 0 from public.products where status = 'draft'), 'anon : aucun brouillon');
select tests.assert((select count(*) = :visible_variants from public.product_variants), 'anon : variantes des produits publiés uniquement');
select tests.assert((select count(*) = 0 from public.variant_costs), 'anon : prix de revient invisibles');
select tests.assert((select count(*) = 0 from public.inventory_levels), 'anon : quantités de stock invisibles');
select tests.assert((select count(*) = 0 from public.orders), 'anon : aucune commande visible');
select tests.assert((select count(*) = 0 from public.customers), 'anon : aucun client visible');
select tests.assert((select count(*) = 0 from public.promo_codes), 'anon : codes promo non énumérables');
select tests.assert((select bool_and(is_public) from public.settings), 'anon : seuls les paramètres publics');
select tests.assert(
  (select availability = 'in_stock' from public.get_storefront_availability(
     array(select id from public.product_variants where sku = 'DEMO-EAR-001'))),
  'anon : disponibilité exposée sans quantité');
select tests.assert(
  (select count(*) = 0 from public.get_storefront_availability(
     array(select id from public.product_variants where sku = 'TEST-DRAFT-001'))),
  'anon : aucune disponibilité pour un produit non publié');
select tests.assert_fails($$insert into public.products (slug, name) values ('pirate', 'x')$$, '42501', 'anon : création de produit refusée');
select tests.assert_fails($$select public.has_permission('orders.read')$$, '42501', 'anon : RPC has_permission refusée');
select tests.assert_fails($$select private.purge_demo_data()$$, '42501', 'anon : purge refusée');
select tests.assert_fails($$select public.record_search_miss('terme')$$, '42501', 'anon : journal des recherches réservé au serveur');
select tests.assert_fails($$select * from public.get_variant_availability('{}')$$, '42501', 'anon : ancienne fonction de disponibilité fermée');
rollback;

-- ---- Client A ----
begin;
select tests.login(:cust_a);
set local role authenticated;
select tests.assert((select count(*) = 1 from public.orders), 'client : ne voit que sa propre commande');
select tests.assert((select count(*) = 0 from public.order_items), 'client : ne voit pas les lignes d''autrui');
select tests.assert((select count(*) = 1 from public.customers), 'client : ne voit que sa fiche');
select tests.assert(not public.has_permission('orders.read'), 'client : aucune permission d''équipe');
select tests.assert_fails(
  $$insert into public.orders (customer_id, contact_name, contact_phone, delivery_address, subtotal_xof, total_xof)
    values ('10000000-0000-4000-8000-00000000000a', 'A', '+221770000001', '{}', 1, 1)$$,
  '42501', 'client : création directe de commande refusée (prix non maîtrisés)');
select tests.assert_fails($$update public.orders set status = 'delivered' where id = '20000000-0000-4000-8000-00000000000a'$$,
  '42501', 'client : modification du statut de sa commande refusée');
select tests.assert((select status = 'pending' from public.orders where id = '20000000-0000-4000-8000-00000000000a'),
  'client : statut de sa commande inchangé');
select tests.assert_fails($$insert into public.staff_members (user_id, role_code) values (auth.uid(), 'owner')$$,
  '42501', 'client : auto-promotion en membre de l''équipe refusée');
select tests.assert_fails(
  $$update public.customers set user_id = '00000000-0000-4000-8000-00000000000b' where user_id = auth.uid()$$,
  '42501', 'client : rattachement à un autre compte refusé');
update public.customers set full_name = 'Client A modifié' where user_id = auth.uid();
select tests.assert((select full_name = 'Client A modifié' from public.customers), 'client : peut modifier sa fiche');
insert into public.wishlist_items (user_id, product_id) select auth.uid(), id from public.products limit 1;
select tests.assert_fails(
  $$insert into public.wishlist_items (user_id, product_id)
    select '00000000-0000-4000-8000-00000000000b', id from public.products limit 1$$,
  '42501', 'client : écriture dans les favoris d''autrui refusée');
insert into public.return_requests (order_id, reason) values ('20000000-0000-4000-8000-00000000000a', 'Produit défectueux à la réception');
select tests.assert_fails(
  $$insert into public.return_requests (order_id, reason) values ('20000000-0000-4000-8000-00000000000b', 'Tentative abusive')$$,
  '42501', 'client : demande de retour sur la commande d''autrui refusée');
select tests.assert_fails(
  $$insert into public.return_requests (order_id, reason, status) values ('20000000-0000-4000-8000-00000000000a', 'Auto-approbation', 'approved')$$,
  '42501', 'client : auto-approbation d''un retour refusée');
select tests.assert_fails($$insert into storage.objects (bucket_id, name) values ('product-media', 'x.png')$$,
  '42501', 'client : téléversement de média refusé');
select tests.assert_fails($$select public.apply_stock_movement(
  (select id from public.product_variants where sku = 'DEMO-EAR-001'), 5, 'adjustment')$$,
  '42501', 'client : mouvement de stock refusé');
rollback;

-- ---- Éditeur catalogue (sans margins.view ni orders.read) ----
begin;
select tests.login(:editor);
set local role authenticated;
select tests.assert((select count(*) = :all_products and count(*) filter (where status = 'draft') > 0 from public.products), 'éditeur : voit aussi les brouillons');
select tests.assert((select count(*) = 0 from public.orders), 'éditeur : pas d''accès aux commandes');
select tests.assert((select count(*) = 0 from public.variant_costs), 'éditeur : pas d''accès aux marges');
select tests.assert_fails($$insert into public.products (slug, name) values ('pirate-editeur', 'x')$$,
  '42501', 'éditeur : écriture directe du catalogue refusée (fonctions contrôlées, D-049)');
select public.catalog_product_create('{"name": "Nouveau (test)", "price_xof": 1000}'::jsonb);
select tests.assert((select count(*) = 1 from public.products where slug = 'nouveau-test'), 'éditeur : peut créer un produit');
insert into storage.objects (bucket_id, name) values ('product-media', 'produits/test.webp');
select tests.assert_fails($$select public.apply_stock_movement(
  (select id from public.product_variants where sku = 'DEMO-EAR-001'), 5, 'adjustment')$$,
  '42501', 'éditeur : ajustement de stock refusé (inventory.adjust requis)');
update public.staff_members set role_code = 'owner' where user_id = auth.uid();
select tests.assert((select role_code = 'catalog_editor' from public.staff_members where user_id = auth.uid()),
  'éditeur : auto-promotion sans effet (RLS)');
rollback;
select tests.assert((select role_code = 'catalog_editor' from public.staff_members where user_id = :editor),
  'éditeur : rôle inchangé');

-- ---- Direction ----
begin;
select tests.login(:owner);
set local role authenticated;
select tests.assert(public.has_permission('users.manage'), 'direction : permission users.manage');
select tests.assert((select count(*) = 2 from public.orders
                     where id in ('20000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-00000000000b')),
  'direction : voit les commandes de tous les clients');
select tests.assert((select count(*) = :all_costs and :all_costs > 0 from public.variant_costs), 'direction : voit les marges');
update public.staff_members set role_code = 'support' where user_id = auth.uid();
select tests.assert((select role_code = 'owner' from public.staff_members where user_id = auth.uid()),
  'direction : ne peut pas modifier son propre rôle (anti-verrouillage)');
select tests.assert_fails($$delete from public.audit_log$$, '42501', 'direction : journal d''audit non effaçable');
rollback;
