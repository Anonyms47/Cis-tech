-- =====================================================================
-- Photos produits (20261211180000, D-055) : écriture seulement par fonctions
-- contrôlées, WebP vérifié en base, droit d'usage confirmé, texte alternatif
-- obligatoire, octets lisibles seulement si le produit est visible, photos
-- relevées intouchables en démonstration, purge. Identités propres au fichier.
-- =====================================================================
\set cat '''98000000-0000-4000-8000-000000000001'''
\set sup '''98000000-0000-4000-8000-000000000002'''
-- WebP réel de 4 × 3 pixels (44 octets) et un faux (signature PNG).
\set webp '''\\x52494646240000005745425056503820180000005001009d012a0400030001402625a40004740000e4400000'''::bytea
\set sha '''aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'''

insert into auth.users (id, email) values
  (:cat, 'cat-media@demo.cis-tech.invalid'), (:sup, 'sup-media@demo.cis-tech.invalid');
insert into public.staff_members (user_id, role_code, is_active) values
  (:cat, 'catalog_editor', true), (:sup, 'support', true);

insert into public.products (slug, name, status, is_demo)
values ('test-photos', '[TEST] Produit photos', 'draft', true);

create function pg_temp.pid() returns uuid language sql as
$$ select id from public.products where slug = 'test-photos' $$;
create function pg_temp.ver() returns integer language sql as
$$ select version from public.products where slug = 'test-photos' $$;
create function pg_temp.src() returns uuid language sql as
$$ select product_id from public.product_images where not is_demo order by product_id limit 1 $$;
create function pg_temp.src_ver() returns integer language sql as
$$ select version from public.products where id = pg_temp.src() $$;
create function pg_temp.img(p_n integer) returns uuid language sql as
$$ select id from public.product_images where product_id = pg_temp.pid() order by position offset p_n limit 1 $$;
grant execute on function pg_temp.pid(), pg_temp.ver(), pg_temp.src(), pg_temp.src_ver(), pg_temp.img(integer) to public;

-- ---------------------------------------------------------------------
-- Droits
-- ---------------------------------------------------------------------
begin;
select tests.login(:sup);
set local role authenticated;
select tests.assert_fails(format($$select public.catalog_image_add(pg_temp.pid(), pg_temp.ver(), 'Photo test',
  'packshot', true, %s, 4, 3, %s, %s, 4, 3, %s)$$, :'webp', :'sha', :'webp', :'sha'),
  '42501', 'service client : envoi de photo refusé');
select tests.assert_fails($$insert into public.media_objects (path, content_type, bytes, byte_size, sha256, width, height)
  values ('media/00000000-0000-4000-8000-000000000000.webp', 'image/webp', '\x00', 1, repeat('a', 64), 1, 1)$$,
  '42501', 'écriture directe des octets refusée');
select tests.assert_fails($$delete from public.product_images$$, '42501', 'suppression directe des photos refusée');
commit;

-- ---------------------------------------------------------------------
-- Envoi
-- ---------------------------------------------------------------------
begin;
select tests.login(:cat);
set local role authenticated;
select tests.assert_fails(format($$select public.catalog_image_add(pg_temp.pid(), pg_temp.ver(), 'Photo test',
  'packshot', false, %s, 4, 3, %s, %s, 4, 3, %s)$$, :'webp', :'sha', :'webp', :'sha'),
  '22023', 'droit d''usage non confirmé : refusé');
select tests.assert_fails(format($$select public.catalog_image_add(pg_temp.pid(), pg_temp.ver(), '  ',
  'packshot', true, %s, 4, 3, %s, %s, 4, 3, %s)$$, :'webp', :'sha', :'webp', :'sha'),
  '22023', 'texte alternatif vide refusé');
select tests.assert_fails(format($$select public.catalog_image_add(pg_temp.pid(), pg_temp.ver(), 'Photo test',
  'packshot', true, '\x89504e470d0a1a0a0000'::bytea, 4, 3, %s, %s, 4, 3, %s)$$, :'sha', :'webp', :'sha'),
  '23514', 'octets non WebP refusés par la base');
select tests.assert_fails(format($$select public.catalog_image_add(pg_temp.pid(), pg_temp.ver(), 'Photo test',
  'packshot', true, %s, 4000, 3, %s, %s, 4, 3, %s)$$, :'webp', :'sha', :'webp', :'sha'),
  '23514', 'dimensions hors limites refusées');

select public.catalog_image_add(pg_temp.pid(), pg_temp.ver(), ' Coque   vue de face ', 'packshot', true,
  :webp, 4, 3, :sha, :webp, 4, 3, :sha);
select public.catalog_image_add(pg_temp.pid(), pg_temp.ver(), 'Coque vue de dos', 'scene', true,
  :webp, 4, 3, :sha, :webp, 4, 3, :sha);
select tests.assert((select count(*) from public.product_images where product_id = pg_temp.pid()) = 2,
  'deux photos ajoutées');
select tests.assert((select alt_text = 'Coque vue de face' and is_demo and usage_permission = 'authorized'
                       and position = 0 and storage_path ~ '^media/.*\.webp$' and thumb_path ~ '-thumb\.webp$'
                     from public.product_images where id = pg_temp.img(0)),
  'photo : texte nettoyé, fictive, droit déclaré, chemins WebP');
select tests.assert((select count(*) from public.media_objects m join public.product_images pi
                       on m.path in (pi.storage_path, pi.thumb_path)
                     where pi.product_id = pg_temp.pid() and m.is_demo) = 4,
  'octets de la photo et de la miniature stockés, fictifs');
commit;

-- ---------------------------------------------------------------------
-- Ordre, texte, suppression
-- ---------------------------------------------------------------------
begin;
select tests.login(:cat);
set local role authenticated;
select tests.assert_fails($$select public.catalog_image_update(pg_temp.pid(), pg_temp.ver(), pg_temp.img(0), null, -1)$$,
  'P0001', 'première photo : impossible de remonter');
select public.catalog_image_update(pg_temp.pid(), pg_temp.ver(), pg_temp.img(0), null, 1);
select tests.assert((select alt_text from public.product_images where id = pg_temp.img(0)) = 'Coque vue de dos',
  'photos échangées');
select public.catalog_image_update(pg_temp.pid(), pg_temp.ver(), pg_temp.img(0), 'Coque, dos', 0);
select tests.assert((select alt_text from public.product_images where id = pg_temp.img(0)) = 'Coque, dos',
  'texte alternatif modifié');
select tests.assert_fails($$select public.catalog_image_update(pg_temp.pid(), pg_temp.ver(), pg_temp.img(0), 'x', 0)$$,
  '22023', 'texte alternatif trop court refusé');

select public.catalog_image_delete(pg_temp.pid(), pg_temp.ver(), pg_temp.img(1));
select tests.assert((select count(*) from public.product_images where product_id = pg_temp.pid()) = 1,
  'photo supprimée');
select tests.assert((select count(*) from public.media_objects m
                     where not exists (select 1 from public.product_images pi
                                       where m.path in (pi.storage_path, pi.thumb_path))) = 0,
  'aucun octet orphelin après suppression');
commit;

-- ---------------------------------------------------------------------
-- Lecture des octets : produit non visible = rien pour le visiteur
-- ---------------------------------------------------------------------
begin;
select tests.login(null, 'anon');
set local role anon;
select tests.assert(not exists (select 1 from public.media_objects m join public.product_images pi
                                  on m.path = pi.storage_path where pi.product_id = pg_temp.pid()),
  'visiteur : octets d''un brouillon illisibles');
commit;
begin;
select tests.login(:sup);
set local role authenticated;
select tests.assert(exists (select 1 from public.media_objects m join public.product_images pi
                              on m.path = pi.storage_path where pi.product_id = pg_temp.pid()),
  'équipe (catalog.read) : octets d''un brouillon lisibles');
commit;

-- ---------------------------------------------------------------------
-- Photos relevées : intouchables en démonstration
-- ---------------------------------------------------------------------
begin;
select tests.login(:cat);
set local role authenticated;
select tests.assert_fails($$select public.catalog_image_delete(pg_temp.src(), pg_temp.src_ver(),
  (select id from public.product_images where product_id = pg_temp.src() limit 1))$$,
  'P0001', 'photo relevée : suppression refusée en démonstration');
select tests.assert_fails($$select public.catalog_image_update(pg_temp.src(), pg_temp.src_ver(),
  (select id from public.product_images where product_id = pg_temp.src() limit 1), 'Nouveau texte', 0)$$,
  'P0001', 'photo relevée : texte non modifiable en démonstration');
commit;

-- ---------------------------------------------------------------------
-- Produit en vente : garde au moins une photo
-- ---------------------------------------------------------------------
begin;
select tests.login(null, 'service_role');
update public.products set status = 'active', published_at = now() where id = pg_temp.pid();
select tests.login(:cat);
set local role authenticated;
select tests.assert_fails($$select public.catalog_image_delete(pg_temp.pid(), pg_temp.ver(), pg_temp.img(0))$$,
  'P0001', 'dernière photo d''un produit en vente : suppression refusée');
rollback;

-- ---------------------------------------------------------------------
-- Purge : photos et octets fictifs effacés, photos relevées conservées
-- ---------------------------------------------------------------------
begin;
select tests.login(null, 'service_role');
select count(*) as releve from public.product_images where not is_demo \gset
select private.purge_demo_data();
select tests.assert(not exists (select 1 from public.product_images where is_demo), 'photos fictives purgées');
select tests.assert(not exists (select 1 from public.media_objects where is_demo), 'octets fictifs purgés');
select tests.assert((select count(*) from public.product_images where not is_demo) = :releve,
  'photos relevées conservées');
rollback;
