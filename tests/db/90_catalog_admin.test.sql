-- =====================================================================
-- Gestion du catalogue par l'équipe (20261211100000, D-049) : droits, écriture
-- directe fermée, création (slug, SKU, fictif), verrou de version, publication
-- validée, variantes, prix barré, coût protégé, provenance « modifiée par l'équipe ».
-- Identités et produits fictifs propres à ce fichier.
-- =====================================================================
\set cat  '''90000000-0000-4000-8000-000000000001'''
\set own  '''90000000-0000-4000-8000-000000000002'''
\set op   '''90000000-0000-4000-8000-000000000003'''
\set sup  '''90000000-0000-4000-8000-000000000004'''

insert into auth.users (id, email) values
  (:cat, 'cat-cat@demo.cis-tech.invalid'), (:own, 'own-cat@demo.cis-tech.invalid'),
  (:op, 'op-cat@demo.cis-tech.invalid'), (:sup, 'sup-cat@demo.cis-tech.invalid');
insert into public.staff_members (user_id, role_code, is_active) values
  (:cat, 'catalog_editor', true), (:own, 'owner', true), (:op, 'order_operator', true),
  (:sup, 'support', true);

-- Catégorie terminale de test, sous un univers de test.
insert into public.categories (slug, name, is_active) values ('test-univers-cat', '[TEST] Univers', true);
insert into public.categories (slug, name, is_active, parent_id)
select 'test-feuille-cat', '[TEST] Feuille', true, id from public.categories where slug = 'test-univers-cat';

-- Produit « relevé » (avec source) pour la provenance.
insert into public.products (slug, name, status, published_at, is_demo, category_id)
select 'test-releve-cat', '[TEST] Produit relevé', 'active', now(), false, id
from public.categories where slug = 'test-feuille-cat';
insert into public.product_variants (product_id, sku, name, price_xof, is_default)
select id, 'TEST-CAT-REL', 'Standard', 9000, true from public.products where slug = 'test-releve-cat';
insert into public.product_sources (product_id, source_system, source_url, observed_at,
                                    verification_status, field_provenance, raw)
select id, 'import', 'https://example.invalid/test', now(), 'observed', '{}', '{}'
from public.products where slug = 'test-releve-cat';

create function pg_temp.pid(p_slug text) returns uuid language sql as
$$ select id from public.products where slug = p_slug $$;
create function pg_temp.ver(p_slug text) returns integer language sql as
$$ select version from public.products where slug = p_slug $$;
create function pg_temp.leaf() returns text language sql as
$$ select id::text from public.categories where slug = 'test-feuille-cat' $$;
grant execute on function pg_temp.pid(text), pg_temp.ver(text), pg_temp.leaf() to public;

-- ---------------------------------------------------------------------
-- Droits et écriture directe
-- ---------------------------------------------------------------------
begin;
select tests.login(:op);
set local role authenticated;
select tests.assert_fails($$select public.catalog_product_create('{"name": "x", "price_xof": 1}')$$,
  '42501', 'opérateur (sans catalog.write) : création refusée');
select tests.assert_fails($$select public.catalog_product_set_status(pg_temp.pid('test-releve-cat'), 1, 'archived')$$,
  '42501', 'opérateur : archivage refusé');
commit;

begin;
select tests.login(:sup);
set local role authenticated;
select tests.assert_fails($$select public.catalog_variant_save(pg_temp.pid('test-releve-cat'), 1, null,
  '{"price_xof": 1}')$$, '42501', 'service client : variante refusée');
commit;

begin;
select tests.login(null, 'anon');
set local role anon;
select tests.assert_fails($$select public.catalog_product_create('{"name": "x", "price_xof": 1}')$$,
  '42501', 'visiteur : création refusée');
commit;

begin;
select tests.login(:cat);
set local role authenticated;
select tests.assert_fails($$update public.product_variants set price_xof = 1 where sku = 'TEST-CAT-REL'$$,
  '42501', 'éditeur : prix modifié directement refusé');
select tests.assert_fails($$update public.products set status = 'archived' where slug = 'test-releve-cat'$$,
  '42501', 'éditeur : statut modifié directement refusé');
select tests.assert_fails($$delete from public.product_variants where sku = 'TEST-CAT-REL'$$,
  '42501', 'éditeur : suppression directe refusée');
select tests.assert_fails($$select public.catalog_variant_set_cost(
  (select id from public.product_variants where sku = 'TEST-CAT-REL'), 1000)$$,
  '42501', 'éditeur (sans margins.view) : coût refusé');
commit;

-- ---------------------------------------------------------------------
-- Création
-- ---------------------------------------------------------------------
begin;
select tests.login(:cat);
set local role authenticated;
create temp table created as select public.catalog_product_create(jsonb_build_object(
  'name', '  Écouteurs Été Pro  ', 'price_xof', 12500, 'category_id', pg_temp.leaf(),
  'short_description', '', 'variant_name', 'Noir')) as r;
select tests.assert((select r ->> 'slug' = 'ecouteurs-ete-pro' from created), 'création : slug sans accents');
select tests.assert((select r ->> 'is_demo' = 'true' from created), 'création : fictive tant que catalog.real_edits_enabled est faux');
select tests.assert(
  (select p.status = 'draft' and p.is_demo and p.name = 'Écouteurs Été Pro' and p.short_description is null
          and p.version = 1 and p.staff_edited_fields = '{}'
   from public.products p where slug = 'ecouteurs-ete-pro'),
  'création : brouillon, nom nettoyé, champ vide absent');
select tests.assert(
  (select count(*) = 1 and bool_and(v.sku ~ '^CT-\d{6}$' and v.is_default and v.price_xof = 12500 and v.name = 'Noir')
   from public.product_variants v where v.product_id = pg_temp.pid('ecouteurs-ete-pro')),
  'création : première variante, SKU généré');
select public.catalog_product_create('{"name": "Écouteurs été pro", "price_xof": 1000}');
select tests.assert((select count(*) = 1 from public.products where slug = 'ecouteurs-ete-pro-2'),
  'création : slug dédoublonné');
select tests.assert_fails($$select public.catalog_product_create('{"name": "  ", "price_xof": 1000}')$$,
  '22023', 'création : nom obligatoire');
select tests.assert_fails($$select public.catalog_product_create('{"name": "x", "price_xof": 0}')$$,
  '22023', 'création : prix nul refusé');
select tests.assert_fails($$select public.catalog_product_create('{"name": "x", "price_xof": "1000"}')$$,
  '22023', 'création : prix non numérique refusé');
select tests.assert_fails($$select public.catalog_product_create('{"name": "x", "price_xof": 10.5}')$$,
  '22023', 'création : prix décimal refusé');
select tests.assert_fails($$select public.catalog_product_create('{"name": "x", "price_xof": 1000, "sku": "TEST-CAT-REL"}')$$,
  '23505', 'création : SKU déjà utilisé refusé');
select tests.assert_fails($$select public.catalog_product_create(jsonb_build_object('name', 'x', 'price_xof', 1000,
  'category_id', (select id from public.categories where slug = 'test-univers-cat')))$$,
  '23514', 'création : univers (catégorie non terminale) refusé');
select tests.assert_fails($$select public.catalog_product_create(jsonb_build_object('name', repeat('x', 201), 'price_xof', 1000))$$,
  '22023', 'création : nom trop long refusé');
commit;

-- ---------------------------------------------------------------------
-- Mise à jour, verrou de version, publication
-- ---------------------------------------------------------------------
begin;
select tests.login(:cat);
set local role authenticated;
select tests.assert_fails($$select public.catalog_product_update(pg_temp.pid('ecouteurs-ete-pro'), 7,
  '{"name": "x"}')$$, 'P0001', 'mise à jour : version périmée refusée');
select public.catalog_product_update(pg_temp.pid('ecouteurs-ete-pro'), 1, jsonb_build_object(
  'name', 'Écouteurs Été Pro', 'category_id', pg_temp.leaf(), 'description', 'Texte saisi.'));
select tests.assert(
  (select version = 2 and description = 'Texte saisi.' and staff_edited_fields = '{}'
   from public.products where slug = 'ecouteurs-ete-pro'),
  'mise à jour : version incrémentée ; produit créé ici sans provenance à marquer');
select tests.assert(
  (select slug = 'ecouteurs-ete-pro' from public.products where id = pg_temp.pid('ecouteurs-ete-pro')),
  'mise à jour : slug inchangé');

select tests.assert_fails($$select public.catalog_product_set_status(pg_temp.pid('ecouteurs-ete-pro-2'),
  pg_temp.ver('ecouteurs-ete-pro-2'), 'active')$$, '23514', 'publication : catégorie obligatoire');
select public.catalog_product_set_status(pg_temp.pid('ecouteurs-ete-pro'), 2, 'active');
select tests.assert(
  (select status = 'active' and published_at is not null and version = 3
   from public.products where slug = 'ecouteurs-ete-pro'),
  'publication : publié, date posée');
select tests.assert_fails($$select public.catalog_product_update(pg_temp.pid('ecouteurs-ete-pro'), 3,
  '{"name": "Écouteurs Été Pro"}')$$, '23514', 'publié : retrait de la catégorie refusé');
select tests.assert(
  (select (public.catalog_product_set_status(pg_temp.pid('ecouteurs-ete-pro'), 3, 'active')) ->> 'changed' = 'false'),
  'publication : rejeu sans effet');
commit;

-- Visible du public une fois publié, brouillon invisible.
begin;
select tests.login(null, 'anon');
set local role anon;
select tests.assert((select count(*) = 1 from public.products where slug = 'ecouteurs-ete-pro'),
  'visiteur : produit publié visible');
select tests.assert((select count(*) = 0 from public.products where slug = 'ecouteurs-ete-pro-2'),
  'visiteur : brouillon invisible');
commit;

-- ---------------------------------------------------------------------
-- Variantes
-- ---------------------------------------------------------------------
begin;
select tests.login(:cat);
set local role authenticated;
select public.catalog_variant_save(pg_temp.pid('ecouteurs-ete-pro'), 3, null,
  '{"name": "Blanc", "price_xof": 13000, "compare_at_price_xof": 15000, "sku": "test-cat-blanc"}');
select tests.assert(
  (select compare_at_price_xof = 15000 and not is_default and position = 1
   from public.product_variants where sku = 'TEST-CAT-BLANC'),
  'variante : ajout, SKU mis en majuscules, prix barré réel');
select tests.assert(pg_temp.ver('ecouteurs-ete-pro') = 4, 'variante : version du produit incrémentée');
select tests.assert_fails($$select public.catalog_variant_save(pg_temp.pid('ecouteurs-ete-pro'), 4,
  (select id from public.product_variants where sku = 'TEST-CAT-BLANC'),
  '{"name": "Blanc", "price_xof": 13000, "compare_at_price_xof": 12000}')$$,
  '22023', 'variante : prix barré inférieur refusé (fausse promotion)');
select tests.assert_fails($$select public.catalog_variant_save(pg_temp.pid('ecouteurs-ete-pro'), 3, null,
  '{"price_xof": 100}')$$, 'P0001', 'variante : version périmée refusée');
select tests.assert_fails($$select public.catalog_variant_save(pg_temp.pid('ecouteurs-ete-pro'), 4,
  (select id from public.product_variants where sku = 'TEST-CAT-REL'), '{"price_xof": 100}')$$,
  'P0002', 'variante : variante d''un autre produit introuvable');

-- Archiver la variante par défaut : la suivante devient la variante par défaut.
select public.catalog_variant_save(pg_temp.pid('ecouteurs-ete-pro'), 4,
  (select id from public.product_variants where product_id = pg_temp.pid('ecouteurs-ete-pro') and is_default),
  '{"name": "Noir", "price_xof": 12500, "status": "archived"}');
select tests.assert(
  (select is_default from public.product_variants where sku = 'TEST-CAT-BLANC'),
  'variante : défaut reporté sur une variante active');
select tests.assert_fails($$select public.catalog_variant_save(pg_temp.pid('ecouteurs-ete-pro'), 5,
  (select id from public.product_variants where sku = 'TEST-CAT-BLANC'),
  '{"name": "Blanc", "price_xof": 13000, "status": "archived"}')$$,
  '23514', 'variante : la dernière variante active d''un produit publié est protégée');
commit;

-- ---------------------------------------------------------------------
-- Provenance : un produit relevé modifié n'est plus présenté comme relevé
-- ---------------------------------------------------------------------
begin;
select tests.login(:cat);
set local role authenticated;
select public.catalog_variant_save(pg_temp.pid('test-releve-cat'), 1,
  (select id from public.product_variants where sku = 'TEST-CAT-REL'), '{"name": "Standard", "price_xof": 9500}');
select public.catalog_product_update(pg_temp.pid('test-releve-cat'), 2, jsonb_build_object(
  'name', '[TEST] Produit relevé', 'category_id', pg_temp.leaf(), 'description', 'Réécrit.'));
select tests.assert(
  (select staff_edited_fields = '{description,priceXOF}' from public.products where slug = 'test-releve-cat'),
  'provenance : prix et description marqués modifiés, nom inchangé non marqué');
commit;

-- ---------------------------------------------------------------------
-- Archivage et restauration
-- ---------------------------------------------------------------------
begin;
select tests.login(:cat);
set local role authenticated;
select public.catalog_product_set_status(pg_temp.pid('test-releve-cat'), 3, 'archived');
select tests.assert(
  (select status = 'archived' and archived_at is not null from public.products where slug = 'test-releve-cat'),
  'archivage : archivé, date posée');
select tests.assert_fails($$select public.catalog_product_update(pg_temp.pid('test-releve-cat'), 4,
  '{"name": "x"}')$$, 'P0001', 'archivé : modification refusée');
select tests.assert_fails($$select public.catalog_product_set_status(pg_temp.pid('test-releve-cat'), 4, 'active')$$,
  'P0001', 'archivé : publication directe refusée');
select public.catalog_product_set_status(pg_temp.pid('test-releve-cat'), 4, 'draft');
select tests.assert(
  (select status = 'draft' and archived_at is null and published_at is not null
   from public.products where slug = 'test-releve-cat'),
  'restauration : brouillon, première date de publication conservée');
commit;

-- ---------------------------------------------------------------------
-- Coût d'achat (direction : catalog.write + margins.view)
-- ---------------------------------------------------------------------
begin;
select tests.login(:own);
set local role authenticated;
select public.catalog_variant_set_cost((select id from public.product_variants where sku = 'TEST-CAT-BLANC'), 8000);
select tests.assert(
  (select cost_price_xof = 8000 and is_demo from public.variant_costs c
   join public.product_variants v on v.id = c.variant_id where v.sku = 'TEST-CAT-BLANC'),
  'coût : enregistré, fictif en démonstration');
select tests.assert_fails($$select public.catalog_variant_set_cost(
  (select id from public.product_variants where sku = 'TEST-CAT-BLANC'), -1)$$,
  '22023', 'coût : négatif refusé');
select public.catalog_variant_set_cost((select id from public.product_variants where sku = 'TEST-CAT-BLANC'), null);
select tests.assert(
  (select count(*) = 0 from public.variant_costs c join public.product_variants v on v.id = c.variant_id
   where v.sku = 'TEST-CAT-BLANC'),
  'coût : effacé (inconnu)');
commit;

-- Audit : chaque écriture est attribuée.
select tests.assert(
  (select count(*) >= 1 from public.audit_log
   where table_name = 'product_variants' and actor_id = :cat and 'price_xof' = any (changed_fields)),
  'audit : changement de prix attribué à l''éditeur');

-- Purge de démonstration : les produits créés ici sont fictifs.
select tests.assert(
  (select bool_and(is_demo) from public.products where slug like 'ecouteurs-ete-pro%'),
  'purge : produits créés par l''équipe marqués fictifs');
