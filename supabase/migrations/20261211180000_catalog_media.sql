-- Photos produits envoyées par l'équipe (AD-02, D-055).
--
-- Le serveur vérifie la signature du fichier, le réencode en WebP (métadonnées EXIF retirées,
-- orientation appliquée, 1600 px au plus) et produit une miniature (400 px). Les octets sont
-- stockés ici (`media_objects`) et servis par la route `/media/…` : aucun téléchargement
-- d'URL distante (pas de SSRF), aucun fichier exécutable. Le passage à Supabase Storage reste
-- possible plus tard sans changer les chemins publics.
--
-- Droits d'usage : l'équipe déclare explicitement avoir le droit d'utiliser la photo ;
-- sans cette déclaration, l'envoi est refusé. En démonstration, les photos ajoutées sont
-- fictives (is_demo) et purgées ; les photos relevées sur le site officiel sont intouchables.

-- 1. Objets binaires -------------------------------------------------------------------------
create table public.media_objects (
  path text primary key
    check (path ~ '^media/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-thumb)?\.webp$'),
  content_type text not null check (content_type = 'image/webp'),
  bytes bytea not null,
  byte_size integer not null check (byte_size between 1 and 2000000),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  width integer not null check (width between 1 and 1600),
  height integer not null check (height between 1 and 1600),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  -- Signature WebP : « RIFF » …. « WEBP ».
  check (substring(bytes from 1 for 4) = '\x52494646'::bytea and substring(bytes from 9 for 4) = '\x57454250'::bytea),
  check (octet_length(bytes) = byte_size)
);
alter table public.media_objects enable row level security;
revoke all on public.media_objects from anon, authenticated;
grant select on public.media_objects to anon, authenticated;

-- 2. Photos produits -------------------------------------------------------------------------
alter table public.product_images
  add column is_demo boolean not null default false,
  add column thumb_path text references public.media_objects (path),
  add column updated_at timestamptz not null default now(),
  add column created_by uuid references auth.users (id) on delete set null;
create index product_images_thumb_idx on public.product_images (thumb_path);

-- Une photo n'est lisible (octets compris) que si son produit est visible, ou par l'équipe.
create policy media_objects_read on public.media_objects for select to anon, authenticated
  using (
    exists (select 1 from public.product_images pi
             where (pi.storage_path = media_objects.path or pi.thumb_path = media_objects.path)
               and private.is_product_visible(pi.product_id))
    or (select private.has_permission('catalog.read'))
  );

-- Plus d'écriture directe sur les photos : fonctions contrôlées uniquement.
drop policy product_images_insert on public.product_images;
drop policy product_images_update on public.product_images;
drop policy product_images_delete on public.product_images;
revoke insert, update, delete, truncate on public.product_images from anon, authenticated;

-- Photos modifiables par l'équipe : en démonstration, seulement les siennes (fictives).
create or replace function private.catalog_image_for_write(p_product_id uuid, p_image_id uuid)
returns public.product_images
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_image public.product_images;
begin
  select * into v_image from public.product_images
   where id = p_image_id and product_id = p_product_id
   for update;
  if not found then
    raise exception 'photo introuvable' using errcode = 'P0002';
  end if;
  if not v_image.is_demo and private.catalog_is_demo() then
    raise exception 'photo relevée sur le site officiel' using errcode = 'P0001', hint = 'source_image';
  end if;
  return v_image;
end;
$$;
revoke all on function private.catalog_image_for_write(uuid, uuid) from public, anon, authenticated;

create or replace function public.catalog_image_add(
  p_product_id uuid,
  p_expected_version integer,
  p_alt text,
  p_presentation text,
  p_rights_confirmed boolean,
  p_main bytea,
  p_main_width integer,
  p_main_height integer,
  p_main_sha256 text,
  p_thumb bytea,
  p_thumb_width integer,
  p_thumb_height integer,
  p_thumb_sha256 text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.products;
  v_alt text;
  v_id uuid := gen_random_uuid();
  v_main text;
  v_thumb text;
  v_demo boolean := private.catalog_is_demo();
  v_version integer;
begin
  v_old := private.catalog_lock_product(p_product_id, p_expected_version);
  if v_old.status = 'archived' then
    raise exception 'produit archivé : le remettre en brouillon d''abord'
      using errcode = 'P0001', hint = 'archived';
  end if;
  if not coalesce(p_rights_confirmed, false) then
    raise exception 'droit d''usage non confirmé' using errcode = '22023', hint = 'rights_required';
  end if;
  v_alt := private.clean_text(regexp_replace(coalesce(p_alt, ''), '\s+', ' ', 'g'), 250);
  if v_alt is null or char_length(v_alt) < 3 then
    raise exception 'texte alternatif obligatoire' using errcode = '22023', hint = 'alt_required';
  end if;
  if coalesce(p_presentation, '') not in ('packshot', 'scene') then
    raise exception 'présentation invalide' using errcode = '22023', hint = 'invalid_presentation';
  end if;
  if (select count(*) from public.product_images where product_id = p_product_id) >= 12 then
    raise exception 'trop de photos' using errcode = 'P0001', hint = 'too_many_images';
  end if;

  v_main := 'media/' || v_id || '.webp';
  v_thumb := 'media/' || v_id || '-thumb.webp';
  -- Les contraintes de table revérifient signature, taille, dimensions et empreinte.
  insert into public.media_objects (path, content_type, bytes, byte_size, sha256, width, height, is_demo, created_by)
  values
    (v_main, 'image/webp', p_main, octet_length(p_main), p_main_sha256, p_main_width, p_main_height, v_demo, auth.uid()),
    (v_thumb, 'image/webp', p_thumb, octet_length(p_thumb), p_thumb_sha256, p_thumb_width, p_thumb_height, v_demo, auth.uid());
  insert into public.product_images
    (id, product_id, storage_path, thumb_path, alt_text, width, height, position, usage_permission,
     sha256, presentation, is_demo, created_by)
  values
    (v_id, p_product_id, v_main, v_thumb, v_alt, p_main_width, p_main_height,
     coalesce((select max(position) + 1 from public.product_images where product_id = p_product_id), 0),
     'authorized', p_main_sha256, p_presentation, v_demo, auth.uid());

  update public.products set version = version + 1 where id = p_product_id
  returning version into v_version;
  perform private.mark_staff_edited(p_product_id, array['photos']);
  return jsonb_build_object('id', v_id, 'version', v_version, 'is_demo', v_demo);
end;
$$;
revoke all on function public.catalog_image_add(uuid, integer, text, text, boolean, bytea, integer, integer, text, bytea, integer, integer, text) from public, anon;
grant execute on function public.catalog_image_add(uuid, integer, text, text, boolean, bytea, integer, integer, text, bytea, integer, integer, text)
  to authenticated, service_role;

-- Texte alternatif et ordre (p_move : -1 vers le début, 1 vers la fin, 0 sans déplacement).
create or replace function public.catalog_image_update(
  p_product_id uuid,
  p_expected_version integer,
  p_image_id uuid,
  p_alt text,
  p_move integer
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_image public.product_images;
  v_neighbor public.product_images;
  v_alt text;
  v_version integer;
begin
  perform private.catalog_lock_product(p_product_id, p_expected_version);
  v_image := private.catalog_image_for_write(p_product_id, p_image_id);
  if coalesce(p_move, 0) not in (-1, 0, 1) then
    raise exception 'déplacement invalide' using errcode = '22023';
  end if;

  if p_alt is not null then
    v_alt := private.clean_text(regexp_replace(p_alt, '\s+', ' ', 'g'), 250);
    if v_alt is null or char_length(v_alt) < 3 then
      raise exception 'texte alternatif obligatoire' using errcode = '22023', hint = 'alt_required';
    end if;
    update public.product_images set alt_text = v_alt, updated_at = now() where id = p_image_id;
  end if;

  if coalesce(p_move, 0) <> 0 then
    select * into v_neighbor from public.product_images
     where product_id = p_product_id
       and case when p_move < 0 then position < v_image.position else position > v_image.position end
     order by case when p_move < 0 then -position else position end
     limit 1
     for update;
    if not found then
      raise exception 'déjà en bout de liste' using errcode = 'P0001', hint = 'image_edge';
    end if;
    -- En démonstration, une photo relevée ne change pas de place.
    if not v_neighbor.is_demo and private.catalog_is_demo() then
      raise exception 'photo relevée sur le site officiel' using errcode = 'P0001', hint = 'source_image';
    end if;
    update public.product_images set position = v_neighbor.position, updated_at = now() where id = v_image.id;
    update public.product_images set position = v_image.position, updated_at = now() where id = v_neighbor.id;
  end if;

  update public.products set version = version + 1 where id = p_product_id
  returning version into v_version;
  perform private.mark_staff_edited(p_product_id, array['photos']);
  return jsonb_build_object('id', p_product_id, 'version', v_version);
end;
$$;
revoke all on function public.catalog_image_update(uuid, integer, uuid, text, integer) from public, anon;
grant execute on function public.catalog_image_update(uuid, integer, uuid, text, integer) to authenticated, service_role;

create or replace function public.catalog_image_delete(
  p_product_id uuid,
  p_expected_version integer,
  p_image_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.products;
  v_image public.product_images;
  v_version integer;
begin
  v_old := private.catalog_lock_product(p_product_id, p_expected_version);
  v_image := private.catalog_image_for_write(p_product_id, p_image_id);
  -- Un produit en vente garde au moins une photo.
  if v_old.status = 'active'
     and (select count(*) from public.product_images where product_id = p_product_id) <= 1 then
    raise exception 'dernière photo d''un produit en vente' using errcode = 'P0001', hint = 'last_image';
  end if;
  delete from public.product_images where id = p_image_id;
  delete from public.media_objects where path in (v_image.storage_path, v_image.thumb_path);
  update public.products set version = version + 1 where id = p_product_id
  returning version into v_version;
  perform private.mark_staff_edited(p_product_id, array['photos']);
  return jsonb_build_object('id', p_product_id, 'version', v_version);
end;
$$;
revoke all on function public.catalog_image_delete(uuid, integer, uuid) from public, anon;
grant execute on function public.catalog_image_delete(uuid, integer, uuid) to authenticated, service_role;

-- 3. Purge de démonstration : reprend la version de 20261211160000 et efface aussi les
-- photos fictives et leurs octets.
create or replace function private.purge_demo_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_orders integer;
  v_customers integer;
  v_products integer;
  v_zones integer;
  v_stock integer;
  v_brands integer;
  v_compat integer;
  v_devices integer;
  v_images integer;
begin
  if (select auth.role()) is distinct from 'service_role' and current_user <> 'postgres' then
    raise exception 'réservé au serveur' using errcode = '42501';
  end if;
  perform set_config('cis.demo_purge', 'on', true);

  delete from public.payments where order_id in (select id from public.orders where is_demo);
  delete from public.shipments where order_id in (select id from public.orders where is_demo);
  delete from public.return_requests where order_id in (select id from public.orders where is_demo);
  delete from public.warranty_claims where order_item_id in
    (select oi.id from public.order_items oi join public.orders o on o.id = oi.order_id where o.is_demo);
  delete from public.order_documents where order_id in (select id from public.orders where is_demo);
  delete from public.order_events where order_id in (select id from public.orders where is_demo);
  delete from public.orders where is_demo;
  get diagnostics v_orders = row_count;
  delete from public.customers where is_demo;
  get diagnostics v_customers = row_count;

  delete from public.stock_movements where variant_id in
    (select variant_id from public.inventory_levels where is_demo)
    or variant_id in (select v.id from public.product_variants v join public.products p on p.id = v.product_id where p.is_demo);
  delete from public.inventory_levels where is_demo or variant_id in
    (select v.id from public.product_variants v join public.products p on p.id = v.product_id where p.is_demo);
  get diagnostics v_stock = row_count;
  delete from public.variant_costs where is_demo;

  delete from public.product_compatibility where is_demo;
  get diagnostics v_compat = row_count;

  -- Photos fictives, puis photos des produits fictifs supprimés (les octets suivent).
  delete from public.product_images where is_demo;
  get diagnostics v_images = row_count;

  delete from public.catalog_import_batches where is_demo;
  update public.products p set status = 'archived', archived_at = coalesce(p.archived_at, now())
   where p.is_demo and exists (select 1 from public.order_items oi
                               join public.product_variants v on v.id = oi.variant_id
                               where v.product_id = p.id);
  delete from public.product_variants where product_id in (
    select p.id from public.products p
    where p.is_demo and not exists (select 1 from public.order_items oi
                                    join public.product_variants v on v.id = oi.variant_id
                                    where v.product_id = p.id));
  delete from public.products p where p.is_demo
    and not exists (select 1 from public.product_variants v where v.product_id = p.id);
  get diagnostics v_products = row_count;

  -- Octets orphelins ou fictifs.
  delete from public.media_objects m
   where m.is_demo
      or not exists (select 1 from public.product_images pi
                      where pi.storage_path = m.path or pi.thumb_path = m.path);

  update public.products set brand_id = null
   where brand_id in (select id from public.brands where is_demo);
  delete from public.brands where is_demo;
  get diagnostics v_brands = row_count;

  delete from public.device_models d where d.is_demo
    and not exists (select 1 from public.product_compatibility pc where pc.device_model_id = d.id);
  get diagnostics v_devices = row_count;

  delete from public.delivery_zones where is_demo;
  get diagnostics v_zones = row_count;

  return jsonb_build_object('orders', v_orders, 'customers', v_customers, 'stock_levels', v_stock,
                            'products', v_products, 'delivery_zones', v_zones, 'brands', v_brands,
                            'compatibility', v_compat, 'device_models', v_devices, 'images', v_images);
end;
$$;
revoke all on function private.purge_demo_data() from public;
grant execute on function private.purge_demo_data() to service_role;
