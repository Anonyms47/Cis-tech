-- =====================================================================
-- Import du catalogue (20261211120000, D-051) : zone d'attente réservée à
-- catalog.write, cellules texte bornées, application tout ou rien par les
-- fonctions catalog_*, verrou de version, reprise sûre (lot rejoué sans effet).
-- Identités et produits fictifs propres à ce fichier.
-- =====================================================================
\set cat  '''95000000-0000-4000-8000-000000000001'''
\set sup  '''95000000-0000-4000-8000-000000000002'''
\set sha  '''aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'''
\set hash '''bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'''

insert into auth.users (id, email) values
  (:cat, 'cat-imp@demo.cis-tech.invalid'), (:sup, 'sup-imp@demo.cis-tech.invalid');
insert into public.staff_members (user_id, role_code, is_active) values
  (:cat, 'catalog_editor', true), (:sup, 'support', true);

insert into public.products (slug, name, status, is_demo)
values ('test-import-existant', '[TEST] Produit importé existant', 'draft', true);
insert into public.product_variants (product_id, sku, name, price_xof, is_default)
select id, 'TEST-IMP-1', 'Standard', 5000, true from public.products where slug = 'test-import-existant';

create function pg_temp.pid(p_slug text) returns uuid language sql as
$$ select id from public.products where slug = p_slug $$;
create function pg_temp.vid(p_sku text) returns uuid language sql as
$$ select id from public.product_variants where sku = p_sku $$;
grant execute on function pg_temp.pid(text), pg_temp.vid(text) to public;

-- ---------------------------------------------------------------------
-- Droits : zone d'attente et application réservées à catalog.write
-- ---------------------------------------------------------------------
begin;
select tests.login(:sup);
set local role authenticated;
select tests.assert_fails($$select public.catalog_import_stage('f.csv', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  'csv', '["sku"]', '[["A"]]', '{}')$$, '42501', 'service client : dépôt refusé');
select tests.assert((select count(*) from public.catalog_import_batches) = 0,
  'service client : aucun lot lisible');
select tests.assert_fails($$insert into public.catalog_import_batches (created_by, file_name, file_sha256,
  file_kind, headers, rows, row_count, is_demo) values (gen_random_uuid(), 'x', repeat('a', 64), 'csv',
  '[]', '[]', 1, true)$$, '42501', 'écriture directe des lots refusée');
commit;

begin;
select tests.login(null, 'anon');
set local role anon;
select tests.assert_fails($$select public.catalog_import_apply(gen_random_uuid(), repeat('b', 64), '[]', '{}')$$,
  '42501', 'visiteur : application refusée');
commit;

-- ---------------------------------------------------------------------
-- Dépôt : bornes et types des cellules
-- ---------------------------------------------------------------------
begin;
select tests.login(:cat);
set local role authenticated;
select tests.assert_fails($$select public.catalog_import_stage('f.csv', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  'csv', '["sku"]', '[[1]]', '{}')$$, '22023', 'cellule non textuelle refusée');
select tests.assert_fails($$select public.catalog_import_stage('f.csv', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  'csv', '["sku"]', (select jsonb_agg(jsonb_build_array('x')) from generate_series(1, 1001)), '{}')$$,
  '22023', 'plus de 1 000 lignes refusées');
select tests.assert_fails($$select public.catalog_import_stage('f.csv', 'pas-une-empreinte',
  'csv', '["sku"]', '[["A"]]', '{}')$$, '23514', 'empreinte de fichier invalide refusée');
select tests.assert_fails($$select public.catalog_import_stage('f.doc', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  'doc', '["sku"]', '[["A"]]', '{}')$$, '23514', 'type de fichier hors liste refusé');
commit;

-- ---------------------------------------------------------------------
-- Application : création + mise à jour en une transaction ; reprise sûre
-- ---------------------------------------------------------------------
begin;
select tests.login(:cat);
set local role authenticated;
create temp table t_batch on commit drop as
select public.catalog_import_stage('catalogue.csv', :sha, 'csv', '["sku","produit"]',
  '[["TEST-IMP-1",""],["","[DÉMO] Import"]]', '{"sku":0}') as id;
select tests.assert((select status from public.catalog_import_batches where id = (select id from t_batch)) = 'staged',
  'lot en attente');
select tests.assert((select is_demo from public.catalog_import_batches where id = (select id from t_batch)),
  'lot fictif tant que les éditions réelles sont désactivées');

create temp table t_ops on commit drop as select jsonb_build_array(
  jsonb_build_object('kind', 'create', 'lines', '[3]'::jsonb,
    'product', '{"name": "[DÉMO] Produit importé test", "category_id": null, "short_description": null, "description": null, "warranty_months": null}'::jsonb,
    'variants', '[{"name": "Rouge", "price_xof": 7000, "compare_at_price_xof": 9000, "status": "active", "sku": "TEST-IMP-NEW"},
                  {"name": "Bleu", "price_xof": 7000, "compare_at_price_xof": null, "status": "archived", "sku": null}]'::jsonb),
  jsonb_build_object('kind', 'update', 'lines', '[2]'::jsonb, 'productId', pg_temp.pid('test-import-existant'),
    'expectedVersion', 1, 'product', null,
    'variants', jsonb_build_array(jsonb_build_object('variantId', pg_temp.vid('TEST-IMP-1'),
      'payload', '{"name": "Standard", "price_xof": 5500, "compare_at_price_xof": null, "status": "active"}'::jsonb)))
) as ops;

create temp table t_report on commit drop as
select public.catalog_import_apply((select id from t_batch), :hash, (select ops from t_ops),
  '{"counts": {"create": 1, "update": 1}}') as r;
select tests.assert(jsonb_array_length((select r -> 'created' from t_report)) = 1, 'rapport : 1 produit créé');
select tests.assert((select price_xof from public.product_variants where sku = 'TEST-IMP-1') = 5500,
  'mise à jour du prix appliquée');
select tests.assert((select compare_at_price_xof from public.product_variants where sku = 'TEST-IMP-NEW') = 9000,
  'prix barré de la première variante appliqué');
select tests.assert((select p.is_demo and p.status = 'draft' from public.products p
                     join public.product_variants v on v.product_id = p.id where v.sku = 'TEST-IMP-NEW'),
  'produit importé : brouillon fictif');
select tests.assert((select count(*) from public.product_variants v join public.product_variants n
                       on n.product_id = v.product_id where n.sku = 'TEST-IMP-NEW' and v.status = 'archived'
                       and v.sku ~ '^CT-\d{6}$') = 1,
  'seconde variante : SKU généré, archivée');
select tests.assert((select status from public.catalog_import_batches where id = (select id from t_batch)) = 'applied',
  'lot marqué appliqué');

-- Reprise : même confirmation rejouée → aucun nouvel effet.
select tests.assert((public.catalog_import_apply((select id from t_batch), :hash, (select ops from t_ops), '{}')
                     ->> 'replayed')::boolean, 'rejeu signalé');
select tests.assert((select count(*) from public.products where name = '[DÉMO] Produit importé test') = 1,
  'rejeu : aucun doublon créé');
select tests.assert_fails($$select public.catalog_import_apply((select id from t_batch), repeat('c', 64), '[]', '{}')$$,
  'P0001', 'autre plan sur un lot appliqué : refusé');
select tests.assert_fails($$select public.catalog_import_set_mapping((select id from t_batch), '{}')$$,
  'P0002', 'association figée après application');
commit;

-- ---------------------------------------------------------------------
-- Tout ou rien : un conflit de version annule tout le lot
-- ---------------------------------------------------------------------
begin;
select tests.login(:cat);
set local role authenticated;
create temp table t_batch2 on commit drop as
select public.catalog_import_stage('conflit.csv', :sha, 'csv', '["sku"]', '[["TEST-IMP-1"]]', '{}') as id;
select tests.assert_fails($$select public.catalog_import_apply((select id from t_batch2), repeat('d', 64),
  jsonb_build_array(
    jsonb_build_object('kind', 'create', 'lines', '[2]'::jsonb,
      'product', '{"name": "[DÉMO] Ne doit pas exister", "category_id": null, "short_description": null, "description": null, "warranty_months": null}'::jsonb,
      'variants', '[{"name": "Standard", "price_xof": 1000, "compare_at_price_xof": null, "status": "active", "sku": null}]'::jsonb),
    jsonb_build_object('kind', 'update', 'lines', '[3]'::jsonb, 'productId', pg_temp.pid('test-import-existant'),
      'expectedVersion', 1, 'product', null,
      'variants', jsonb_build_array(jsonb_build_object('variantId', pg_temp.vid('TEST-IMP-1'),
        'payload', '{"name": "Standard", "price_xof": 6000, "compare_at_price_xof": null, "status": "active"}'::jsonb)))),
  '{}')$$, 'P0001', 'version périmée : lot refusé');
commit;

select tests.assert((select count(*) from public.products where name = '[DÉMO] Ne doit pas exister') = 0,
  'lot refusé : la création qui le précédait est annulée');
select tests.assert((select price_xof from public.product_variants where sku = 'TEST-IMP-1') = 5500,
  'lot refusé : prix inchangé');
select tests.assert((select status from public.catalog_import_batches where file_name = 'conflit.csv') = 'staged',
  'lot refusé : reste en attente');

-- Purge de démonstration : les lots fictifs disparaissent avec les produits fictifs.
begin;
select tests.login(null, 'service_role');
set local role service_role;
select private.purge_demo_data();
select tests.assert((select count(*) from public.catalog_import_batches where is_demo) = 0,
  'purge : lots fictifs supprimés');
select tests.assert((select count(*) from public.products where is_demo and status <> 'archived') = 0,
  'purge : aucun produit fictif ne reste en vente (cités par une commande conservée : archivés)');
select tests.assert((select count(*) from public.products p where p.is_demo and not exists (
                       select 1 from public.order_items oi join public.product_variants v on v.id = oi.variant_id
                       where v.product_id = p.id)) = 0,
  'purge : produits fictifs non cités supprimés');
rollback;
