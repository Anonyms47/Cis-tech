-- =====================================================================
-- Caractéristiques techniques (20261211200000, D-056) : écriture seulement
-- par fonctions contrôlées, libellé unique, ordre, purge des fictives.
-- =====================================================================
\set cat '''97b00000-0000-4000-8000-000000000001'''
\set sup '''97b00000-0000-4000-8000-000000000002'''

insert into auth.users (id, email) values
  (:cat, 'cat-spec@demo.cis-tech.invalid'), (:sup, 'sup-spec@demo.cis-tech.invalid');
insert into public.staff_members (user_id, role_code, is_active) values
  (:cat, 'catalog_editor', true), (:sup, 'support', true);
insert into public.products (slug, name, status, is_demo)
values ('test-specs', '[TEST] Produit caractéristiques', 'draft', true);

create function pg_temp.pid() returns uuid language sql as
$$ select id from public.products where slug = 'test-specs' $$;
create function pg_temp.ver() returns integer language sql as
$$ select version from public.products where slug = 'test-specs' $$;
create function pg_temp.sid(p_label text) returns uuid language sql as
$$ select id from public.product_specs where product_id = pg_temp.pid() and label = p_label $$;
grant execute on function pg_temp.pid(), pg_temp.ver(), pg_temp.sid(text) to public;

begin;
select tests.login(:sup);
set local role authenticated;
select tests.assert_fails($$select public.catalog_spec_save(pg_temp.pid(), pg_temp.ver(), null, null, 'Capacité', '10000', 'mAh')$$,
  '42501', 'service client : saisie refusée');
select tests.assert_fails($$insert into public.product_specs (product_id, label, value) values (pg_temp.pid(), 'X', 'Y')$$,
  '42501', 'écriture directe refusée');
rollback;

begin;
select tests.login(:cat);
set local role authenticated;
select tests.assert(
  (public.catalog_spec_save(pg_temp.pid(), pg_temp.ver(), null, ' Batterie ', '  Capacité  ', ' 10 000 ', ' mAh ') ->> 'is_demo')::boolean,
  'caractéristique fictive en démonstration');
select tests.assert(
  (select group_name = 'Batterie' and label = 'Capacité' and value = '10 000' and unit = 'mAh' and is_demo
     from public.product_specs where product_id = pg_temp.pid()),
  'espaces nettoyés');
select public.catalog_spec_save(pg_temp.pid(), pg_temp.ver(), null, null, 'Ports', 'USB-C', null);
select tests.assert_fails($$select public.catalog_spec_save(pg_temp.pid(), pg_temp.ver(), null, null, 'capacite', '5', null)$$,
  '23505', 'libellé en double refusé (accents et casse ignorés)');
select tests.assert_fails($$select public.catalog_spec_save(pg_temp.pid(), pg_temp.ver(), null, null, '', '5', null)$$,
  '22023', 'libellé vide refusé');
select tests.assert_fails($$select public.catalog_spec_save(pg_temp.pid(), pg_temp.ver(), null, null, 'Poids', ' ', null)$$,
  '22023', 'valeur vide refusée');
select tests.assert_fails($$select public.catalog_spec_save(pg_temp.pid(), 1, null, null, 'Poids', '200', 'g')$$,
  'P0001', 'version périmée refusée');
select public.catalog_spec_remove_or_move(pg_temp.pid(), pg_temp.ver(), pg_temp.sid('Ports'), -1);
select tests.assert(
  (select array_agg(label order by position) = array['Ports', 'Capacité'] from public.product_specs where product_id = pg_temp.pid()),
  'ordre modifié');
select public.catalog_spec_remove_or_move(pg_temp.pid(), pg_temp.ver(), pg_temp.sid('Ports'), null);
select tests.assert((select count(*) = 1 from public.product_specs where product_id = pg_temp.pid()),
  'suppression');
select tests.assert((select 'specs' = any(staff_edited_fields) or not exists (select 1 from public.product_sources where product_id = pg_temp.pid())
                       from public.products where id = pg_temp.pid()), 'modification tracée si produit relevé');
reset role;
select tests.login(null, 'service_role');
select private.purge_demo_data();
select tests.assert(not exists (select 1 from public.product_specs where is_demo), 'caractéristiques fictives purgées');
rollback;
