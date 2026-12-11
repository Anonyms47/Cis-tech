-- =====================================================================
-- Zones de livraison administrables (20261211210000, D-057) : écriture
-- seulement par fonction contrôlée (delivery.manage), quartiers nettoyés,
-- tarif inconnu permis, verrou de version, zones non fictives protégées
-- en démonstration. Identités propres au fichier.
-- =====================================================================
\set mgr '''99000000-0000-4000-8000-000000000001'''
\set cat '''99000000-0000-4000-8000-000000000002'''

insert into auth.users (id, email) values
  (:mgr, 'mgr-zone@demo.cis-tech.invalid'), (:cat, 'cat-zone@demo.cis-tech.invalid');
insert into public.staff_members (user_id, role_code, is_active) values
  (:mgr, 'manager', true), (:cat, 'catalog_editor', true);

-- Zone « réelle » (non fictive) simulée pour le verrou de démonstration.
insert into public.delivery_zones (slug, name, districts, fee_xof, is_active, is_demo)
values ('test-zone-reelle', '[TEST] Zone réelle', '{Plateau}', 1000, false, false);

create function pg_temp.zid(p_name text) returns uuid language sql as
$$ select id from public.delivery_zones where name = p_name $$;
create function pg_temp.zver(p_name text) returns integer language sql as
$$ select version from public.delivery_zones where name = p_name $$;
grant execute on function pg_temp.zid(text), pg_temp.zver(text) to public;

-- ---------------------------------------------------------------------
-- Droits
-- ---------------------------------------------------------------------
begin;
select tests.login(:cat);
set local role authenticated;
select tests.assert_fails($$select public.delivery_zone_save(null, 0, 'Zone test', '{A}', 1000, null, null, true)$$,
  '42501', 'rôle catalogue : création de zone refusée');
select tests.assert_fails($$insert into public.delivery_zones (slug, name) values ('directe', 'Directe')$$,
  '42501', 'écriture directe des zones refusée');
select tests.assert_fails($$update public.delivery_zones set fee_xof = 0$$,
  '42501', 'modification directe des tarifs refusée');
rollback;

begin;
select tests.login(null);
set local role anon;
select tests.assert_fails($$select public.delivery_zone_save(null, 0, 'Zone anonyme', '{A}', 1000, null, null, true)$$,
  '42501', 'visiteur : création refusée');
rollback;

-- ---------------------------------------------------------------------
-- Création, nettoyage, tarif inconnu, conflit de version
-- ---------------------------------------------------------------------
begin;
select tests.login(:mgr);
set local role authenticated;

select tests.assert(
  (public.delivery_zone_save(null, 0, '  Zone   Test  Nord ', array[' Yoff ', 'yoff', '', 'Ngor', 'Ouakam'],
     null, ' 24 à 48 h ', null, true) ->> 'is_demo')::boolean,
  'zone créée fictive en démonstration');
select tests.assert(
  (select name = 'Zone Test Nord' and districts = array['Yoff', 'Ngor', 'Ouakam']
          and fee_xof is null and is_active and estimated_delay = '24 à 48 h' and is_demo
     from public.delivery_zones where slug = 'zone-test-nord'),
  'nom et quartiers nettoyés, doublons retirés, tarif inconnu permis');

select tests.assert_fails($$select public.delivery_zone_save(null, 0, 'zone test nord', '{X}', 500, null, null, false)$$,
  '23505', 'nom en double refusé (casse ignorée)');
select tests.assert_fails($$select public.delivery_zone_save(null, 0, 'Zone vide', '{}', 500, null, null, true)$$,
  '22023', 'zone active sans quartier refusée');
select tests.assert_fails($$select public.delivery_zone_save(null, 0, 'Zone chère', '{A}', -5, null, null, false)$$,
  '22023', 'tarif négatif refusé');
select tests.assert_fails($$select public.delivery_zone_save(null, 0, 'Z', '{A}', 500, null, null, false)$$,
  '22023', 'nom trop court refusé');

select public.delivery_zone_save(pg_temp.zid('Zone Test Nord'), 1, 'Zone Test Nord', '{Yoff}', 1500,
  '48 h', 'Frais à confirmer', true);
select tests.assert((select fee_xof = 1500 and version = 2 from public.delivery_zones where slug = 'zone-test-nord'),
  'modification enregistrée, version incrémentée');
select tests.assert_fails($$select public.delivery_zone_save(pg_temp.zid('Zone Test Nord'), 1, 'Zone Test Nord',
  '{Yoff}', 9999, null, null, true)$$, 'P0001', 'version périmée refusée');
select tests.assert((select fee_xof = 1500 from public.delivery_zones where slug = 'zone-test-nord'),
  'rien écrasé après le conflit');

select tests.assert_fails($$select public.delivery_zone_save(pg_temp.zid('[TEST] Zone réelle'),
  pg_temp.zver('[TEST] Zone réelle'), '[TEST] Zone réelle', '{Plateau}', 0, null, null, true)$$,
  'P0001', 'zone non fictive intouchable en démonstration');
rollback;

-- ---------------------------------------------------------------------
-- Visibilité et purge
-- ---------------------------------------------------------------------
begin;
select tests.login(:mgr);
set local role authenticated;
select public.delivery_zone_save(null, 0, 'Zone Inactive Test', '{A}', 1000, null, null, false);
reset role;
select tests.login(null);
set local role anon;
select tests.assert(not exists (select 1 from public.delivery_zones where name = 'Zone Inactive Test'),
  'zone inactive invisible des visiteurs');
reset role;
select tests.login(null, 'service_role');
select private.purge_demo_data();
select tests.assert(not exists (select 1 from public.delivery_zones where name = 'Zone Inactive Test'),
  'zone fictive purgée');
select tests.assert(exists (select 1 from public.delivery_zones where slug = 'test-zone-reelle'),
  'zone non fictive conservée');
rollback;
