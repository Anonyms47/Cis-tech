-- =====================================================================
-- Marques et codes-barres internes (20261211140000, D-053) : écriture
-- seulement par fonctions contrôlées, clé GTIN vérifiée, unicité, code
-- interne de préfixe 20, marques fictives purgées. Identités propres au fichier.
-- =====================================================================
\set cat '''96000000-0000-4000-8000-000000000001'''
\set sup '''96000000-0000-4000-8000-000000000002'''

insert into auth.users (id, email) values
  (:cat, 'cat-brand@demo.cis-tech.invalid'), (:sup, 'sup-brand@demo.cis-tech.invalid');
insert into public.staff_members (user_id, role_code, is_active) values
  (:cat, 'catalog_editor', true), (:sup, 'support', true);

insert into public.products (slug, name, status, is_demo)
values ('test-marque-code', '[TEST] Produit marque et code', 'draft', true);
insert into public.product_variants (product_id, sku, name, price_xof, is_default)
select id, 'TEST-BC-1', 'Noir', 5000, true from public.products where slug = 'test-marque-code';
insert into public.product_variants (product_id, sku, name, price_xof)
select id, 'TEST-BC-2', 'Blanc', 5000 from public.products where slug = 'test-marque-code';

create function pg_temp.pid() returns uuid language sql as
$$ select id from public.products where slug = 'test-marque-code' $$;
create function pg_temp.ver() returns integer language sql as
$$ select version from public.products where slug = 'test-marque-code' $$;
create function pg_temp.vid(p_sku text) returns uuid language sql as
$$ select id from public.product_variants where sku = p_sku $$;
grant execute on function pg_temp.pid(), pg_temp.ver(), pg_temp.vid(text) to public;

-- ---------------------------------------------------------------------
-- Clé de contrôle GTIN
-- ---------------------------------------------------------------------
select tests.assert(private.gtin_valid('4006381333931'), 'EAN-13 valide accepté');
select tests.assert(not private.gtin_valid('4006381333932'), 'EAN-13 à clé fausse refusé');
select tests.assert(private.gtin_valid('036000291452'), 'UPC-A valide accepté');
select tests.assert(private.gtin_valid('96385074'), 'EAN-8 valide accepté');
select tests.assert(not private.gtin_valid('12345'), 'longueur invalide refusée');
select tests.assert(not private.gtin_valid('40063813339AB'), 'caractères non numériques refusés');

-- ---------------------------------------------------------------------
-- Droits
-- ---------------------------------------------------------------------
begin;
select tests.login(:sup);
set local role authenticated;
select tests.assert_fails($$select public.catalog_brand_save(null, 'Marque test', true)$$,
  '42501', 'service client : création de marque refusée');
select tests.assert_fails($$select public.catalog_variant_set_barcode(pg_temp.pid(), pg_temp.ver(),
  pg_temp.vid('TEST-BC-1'), null, true)$$, '42501', 'service client : code-barres refusé');
select tests.assert_fails($$insert into public.brands (slug, name) values ('directe', 'Directe')$$,
  '42501', 'écriture directe des marques refusée');
commit;

begin;
select tests.login(null, 'anon');
set local role anon;
select tests.assert_fails($$select public.catalog_brand_save(null, 'Marque test', true)$$,
  '42501', 'visiteur : création de marque refusée');
commit;

-- ---------------------------------------------------------------------
-- Marques
-- ---------------------------------------------------------------------
begin;
select tests.login(:cat);
set local role authenticated;
select tests.assert((public.catalog_brand_save(null, '[DÉMO] Écoute Pro', true) ->> 'slug') = 'demo-ecoute-pro',
  'slug de marque sans accents');
select tests.assert((select is_demo from public.brands where slug = 'demo-ecoute-pro'),
  'marque créée en démonstration : fictive');
select tests.assert_fails($$select public.catalog_brand_save(null, '[demo] ecoute pro', true)$$,
  '23505', 'doublon (casse et accents ignorés) refusé');
select tests.assert_fails($$select public.catalog_brand_save(null, '   ', true)$$,
  '22023', 'nom vide refusé');

select public.catalog_product_set_brand(pg_temp.pid(), pg_temp.ver(),
  (select id from public.brands where slug = 'demo-ecoute-pro'));
select tests.assert((select b.slug from public.products p join public.brands b on b.id = p.brand_id
                     where p.slug = 'test-marque-code') = 'demo-ecoute-pro', 'marque associée au produit');
select tests.assert_fails($$select public.catalog_product_set_brand(pg_temp.pid(), pg_temp.ver() - 1, null)$$,
  'P0001', 'version périmée refusée');

select public.catalog_brand_save((select id from public.brands where slug = 'demo-ecoute-pro'),
  '[DÉMO] Écoute Pro', false);
select tests.assert_fails($$select public.catalog_product_set_brand(pg_temp.pid(), pg_temp.ver(),
  (select id from public.brands where slug = 'demo-ecoute-pro'))$$, '23514', 'marque inactive refusée');
select public.catalog_product_set_brand(pg_temp.pid(), pg_temp.ver(), null);
select tests.assert((select brand_id is null from public.products where slug = 'test-marque-code'),
  'marque retirée du produit');
commit;

begin;
select tests.login(null, 'anon');
set local role anon;
select tests.assert(not exists (select 1 from public.brands where slug = 'demo-ecoute-pro'),
  'visiteur : marque inactive invisible');
commit;

-- ---------------------------------------------------------------------
-- Codes-barres
-- ---------------------------------------------------------------------
begin;
select tests.login(:cat);
set local role authenticated;
select tests.assert_fails($$select public.catalog_variant_set_barcode(pg_temp.pid(), pg_temp.ver(),
  pg_temp.vid('TEST-BC-1'), '4006381333932', false)$$, '22023', 'clé de contrôle fausse refusée');
select public.catalog_variant_set_barcode(pg_temp.pid(), pg_temp.ver(), pg_temp.vid('TEST-BC-1'),
  '4006 3813-33931', false);
select tests.assert((select barcode from public.product_variants where sku = 'TEST-BC-1') = '4006381333931',
  'GTIN saisi normalisé (espaces et tirets retirés)');
select tests.assert_fails($$select public.catalog_variant_set_barcode(pg_temp.pid(), pg_temp.ver(),
  pg_temp.vid('TEST-BC-2'), '4006381333931', false)$$, '23505', 'code-barres en double refusé');

select public.catalog_variant_set_barcode(pg_temp.pid(), pg_temp.ver(), pg_temp.vid('TEST-BC-2'), null, true);
select tests.assert((select barcode ~ '^20[0-9]{11}$' and private.gtin_valid(barcode)
                     from public.product_variants where sku = 'TEST-BC-2'),
  'code interne généré : EAN-13 de préfixe 20 à clé valide');
select public.catalog_variant_set_barcode(pg_temp.pid(), pg_temp.ver(), pg_temp.vid('TEST-BC-1'), '', false);
select tests.assert((select barcode is null from public.product_variants where sku = 'TEST-BC-1'),
  'code-barres retiré');
select tests.assert_fails($$select public.catalog_variant_set_barcode(pg_temp.pid(), pg_temp.ver(),
  (select id from public.product_variants where sku <> 'TEST-BC-1' and sku <> 'TEST-BC-2' limit 1), null, true)$$,
  'P0002', 'variante d''un autre produit refusée');
commit;

select tests.assert_fails($$update public.product_variants set barcode = '123' where sku = 'TEST-BC-1'$$,
  '23514', 'contrainte de table : GTIN invalide refusé même en accès direct');

-- ---------------------------------------------------------------------
-- Purge : marques fictives effacées, produits conservés sans marque
-- ---------------------------------------------------------------------
begin;
select tests.login(null, 'service_role');
insert into public.brands (slug, name, is_demo) values ('demo-purge', '[DÉMO] Purge', true);
update public.products set brand_id = (select id from public.brands where slug = 'demo-purge')
 where id = (select id from public.products where not is_demo limit 1);
select private.purge_demo_data();
select tests.assert(not exists (select 1 from public.brands where is_demo), 'marques fictives purgées');
select tests.assert(not exists (select 1 from public.products p where p.brand_id is not null
                                and not exists (select 1 from public.brands b where b.id = p.brand_id)),
  'aucun produit ne cite une marque supprimée');
rollback;
