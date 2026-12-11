-- =====================================================================
-- Compatibilité appareils (20261211160000, D-054) : écriture seulement par
-- fonctions contrôlées, preuve obligatoire, déclarations relevées sur le site
-- officiel intouchables en démonstration, lignes fictives purgées.
-- Identités propres au fichier.
-- =====================================================================
\set cat '''97000000-0000-4000-8000-000000000001'''
\set sup '''97000000-0000-4000-8000-000000000002'''

insert into auth.users (id, email) values
  (:cat, 'cat-compat@demo.cis-tech.invalid'), (:sup, 'sup-compat@demo.cis-tech.invalid');
insert into public.staff_members (user_id, role_code, is_active) values
  (:cat, 'catalog_editor', true), (:sup, 'support', true);

-- Produit relevé portant une déclaration du vendeur, et un modèle qu'il ne cite pas.
create function pg_temp.src() returns uuid language sql as
$$ select product_id from public.product_compatibility where basis = 'vendor_listing'
   order by product_id limit 1 $$;
create function pg_temp.src_dev() returns uuid language sql as
$$ select device_model_id from public.product_compatibility where product_id = pg_temp.src()
   order by device_model_id limit 1 $$;
insert into public.device_models (slug, name, family) values ('test-appareil-97', '[TEST] Appareil 97', 'Test');
create function pg_temp.other_dev() returns uuid language sql as
$$ select id from public.device_models where slug = 'test-appareil-97' $$;
create function pg_temp.ver() returns integer language sql as
$$ select version from public.products where id = pg_temp.src() $$;
grant execute on function pg_temp.src(), pg_temp.src_dev(), pg_temp.other_dev(), pg_temp.ver() to public;

select tests.assert((select count(*) from public.product_compatibility
                     where basis = 'vendor_listing' and not is_demo) = 12,
  'déclarations relevées : 12 lignes du vendeur, non fictives');
select tests.assert(pg_temp.other_dev() is not null, 'un modèle non cité existe pour le test');

-- ---------------------------------------------------------------------
-- Droits
-- ---------------------------------------------------------------------
begin;
select tests.login(:sup);
set local role authenticated;
select tests.assert_fails($$select public.catalog_device_save(null, 'Appareil test', null)$$,
  '42501', 'service client : création de modèle refusée');
select tests.assert_fails($$select public.catalog_compatibility_set(pg_temp.src(), pg_temp.ver(),
  pg_temp.other_dev(), 'confirmed', 'Essai en boutique réussi')$$, '42501',
  'service client : compatibilité refusée');
select tests.assert_fails($$insert into public.device_models (slug, name) values ('direct', 'Direct')$$,
  '42501', 'écriture directe des modèles refusée');
select tests.assert(public.catalog_edits_are_demo(), 'service client : lit le mode (démonstration)');
select tests.assert_fails($$delete from public.product_compatibility$$ , '42501',
  'suppression directe des compatibilités refusée');
commit;

begin;
select tests.login(null, 'anon');
set local role anon;
select tests.assert_fails($$select public.catalog_edits_are_demo()$$, '42501', 'visiteur : mode illisible');
select tests.assert_fails($$select public.catalog_compatibility_set(pg_temp.src(), 1,
  pg_temp.other_dev(), 'confirmed', 'Essai en boutique réussi')$$, '42501',
  'visiteur : compatibilité refusée');
commit;

-- ---------------------------------------------------------------------
-- Modèles d'appareils
-- ---------------------------------------------------------------------
begin;
select tests.login(:cat);
set local role authenticated;
select tests.assert((public.catalog_device_save(null, '[DÉMO] Téléphone Été', 'Téléphones') ->> 'slug')
  = 'demo-telephone-ete', 'slug de modèle sans accents');
select tests.assert((select is_demo from public.device_models where slug = 'demo-telephone-ete'),
  'modèle créé en démonstration : fictif');
select tests.assert_fails($$select public.catalog_device_save(null, '[demo] telephone ete', null)$$,
  '23505', 'doublon (casse et accents ignorés) refusé');
select tests.assert_fails($$select public.catalog_device_save(
  (select id from public.device_models where slug = 'airpods-4'), 'AirPods Quatre', 'AirPods')$$,
  'P0001', 'modèle relevé sur le site officiel : non renommable en démonstration');
commit;

-- ---------------------------------------------------------------------
-- Compatibilités
-- ---------------------------------------------------------------------
begin;
select tests.login(:cat);
set local role authenticated;
select tests.assert_fails($$select public.catalog_compatibility_set(pg_temp.src(), pg_temp.ver(),
  pg_temp.other_dev(), 'confirmed', 'ok')$$, '22023', 'preuve trop courte refusée');
select tests.assert_fails($$select public.catalog_compatibility_set(pg_temp.src(), pg_temp.ver(),
  pg_temp.other_dev(), 'unknown', 'Essai en boutique réussi')$$, '22023',
  '« inconnu » ne s''enregistre pas : on retire la ligne');
select tests.assert_fails($$select public.catalog_compatibility_set(pg_temp.src(), pg_temp.ver(),
  pg_temp.src_dev(), 'incompatible', 'Essai en boutique : ne se ferme pas')$$, 'P0001',
  'déclaration du vendeur intouchable en démonstration');
select tests.assert_fails($$select public.catalog_compatibility_set(pg_temp.src(), pg_temp.ver(),
  pg_temp.src_dev(), null, null)$$, 'P0001', 'déclaration du vendeur non retirable en démonstration');
select tests.assert_fails($$select public.catalog_compatibility_set(pg_temp.src(), pg_temp.ver() - 1,
  pg_temp.other_dev(), 'confirmed', 'Essai en boutique réussi')$$, 'P0001', 'version périmée refusée');

select public.catalog_compatibility_set(pg_temp.src(), pg_temp.ver(), pg_temp.other_dev(),
  'incompatible', '  Essai en boutique :   le boîtier ne se ferme pas  ');
select tests.assert((select status = 'incompatible' and basis = 'staff_verified' and is_demo
                       and evidence = 'Essai en boutique : le boîtier ne se ferme pas'
                       and updated_by = '97000000-0000-4000-8000-000000000001'::uuid
                     from public.product_compatibility
                     where product_id = pg_temp.src() and device_model_id = pg_temp.other_dev()),
  'vérification de l''équipe : statut, base, fictive, preuve nettoyée, auteur');
select tests.assert((select 'compatibility' = any (staff_edited_fields) from public.products
                     where id = pg_temp.src()), 'produit relevé marqué modifié (compatibilité)');
select public.catalog_compatibility_set(pg_temp.src(), pg_temp.ver(), pg_temp.other_dev(),
  'confirmed', 'Essai en boutique : fermeture correcte');
select tests.assert((select status from public.product_compatibility
                     where product_id = pg_temp.src() and device_model_id = pg_temp.other_dev()) = 'confirmed',
  'vérification modifiée');
select public.catalog_compatibility_set(pg_temp.src(), pg_temp.ver(), pg_temp.other_dev(), null, null);
select tests.assert(not exists (select 1 from public.product_compatibility
                                where product_id = pg_temp.src() and device_model_id = pg_temp.other_dev()),
  'ligne retirée : retour à « inconnu »');
select tests.assert_fails($$select public.catalog_compatibility_set(pg_temp.src(), pg_temp.ver(),
  pg_temp.other_dev(), null, null)$$, 'P0002', 'rien à retirer');
commit;

select tests.assert_fails($$insert into public.product_compatibility
  (product_id, device_model_id, status, evidence, basis)
  values (pg_temp.src(), pg_temp.other_dev(), 'unknown', 'Vérifié', 'staff_verified')$$,
  '23514', 'contrainte de table : une vérification dit compatible ou non');

-- ---------------------------------------------------------------------
-- Hors démonstration : l'équipe peut requalifier une déclaration du vendeur
-- ---------------------------------------------------------------------
begin;
select tests.login(null, 'service_role');
update public.settings set value = 'true'::jsonb where key = 'catalog.real_edits_enabled';
select tests.login(:cat);
set local role authenticated;
select public.catalog_compatibility_set(pg_temp.src(), pg_temp.ver(), pg_temp.src_dev(),
  'confirmed', 'Essai en boutique sur l''appareil réel');
select tests.assert((select basis = 'staff_verified' and not is_demo from public.product_compatibility
                     where product_id = pg_temp.src() and device_model_id = pg_temp.src_dev()),
  'hors démonstration : déclaration vérifiée par l''équipe, non fictive');
rollback;

-- ---------------------------------------------------------------------
-- Purge : lignes et modèles fictifs effacés, déclarations du vendeur conservées
-- ---------------------------------------------------------------------
begin;
select tests.login(null, 'service_role');
insert into public.device_models (slug, name, is_demo) values ('demo-purge-dev', '[DÉMO] Purge', true);
insert into public.product_compatibility (product_id, device_model_id, status, evidence, basis, is_demo)
values (pg_temp.src(), (select id from public.device_models where slug = 'demo-purge-dev'),
        'confirmed', 'Vérification fictive', 'staff_verified', true);
select private.purge_demo_data();
select tests.assert(not exists (select 1 from public.product_compatibility where is_demo),
  'compatibilités fictives purgées');
select tests.assert(not exists (select 1 from public.device_models where is_demo), 'modèles fictifs purgés');
select tests.assert((select count(*) from public.product_compatibility where basis = 'vendor_listing') = 12,
  'déclarations du vendeur conservées');
rollback;
