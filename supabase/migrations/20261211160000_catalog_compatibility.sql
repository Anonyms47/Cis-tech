-- Compatibilité appareils vérifiée (AD-02, D-054).
--
-- Statuts : confirmé / incompatible ; « inconnu » = aucune ligne (jamais déduit, en
-- particulier jamais de la seule connectique). Chaque ligne indique sa base :
--   vendor_listing : modèle proposé au choix sur le site officiel (déclaration du vendeur,
--                    non testée) — lignes relevées en lecture seule ;
--   staff_verified : vérification faite par l'équipe, avec la preuve décrite.
-- En démonstration, l'équipe ne peut ni modifier ni retirer une déclaration relevée sur le
-- site officiel ; ses propres lignes sont fictives (is_demo), jamais utilisées par le Finder
-- ni par la recherche par appareil, et effacées par la purge.

-- 1. Modèles d'appareils -------------------------------------------------------------------
alter table public.device_models add column is_demo boolean not null default false;
create unique index device_models_name_key on public.device_models (private.normalize_search(btrim(name)));

-- 2. Compatibilités ------------------------------------------------------------------------
alter table public.product_compatibility
  add column basis text not null default 'vendor_listing'
    check (basis in ('vendor_listing', 'staff_verified')),
  add column is_demo boolean not null default false,
  add column updated_at timestamptz not null default now(),
  add column updated_by uuid references auth.users (id) on delete set null;
-- Une vérification de l'équipe dit toujours si c'est compatible ou non.
alter table public.product_compatibility
  add constraint product_compatibility_staff_status_check
    check (basis = 'vendor_listing' or status in ('confirmed', 'incompatible'));

-- Plus d'écriture directe : fonctions contrôlées uniquement.
drop policy device_models_write on public.device_models;
drop policy product_compatibility_write on public.product_compatibility;
revoke insert, update, delete, truncate on public.device_models from anon, authenticated;
revoke insert, update, delete, truncate on public.product_compatibility from anon, authenticated;

create or replace function public.catalog_device_save(p_device_id uuid, p_name text, p_family text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_family text;
  v_base text;
  v_slug text;
  v_n integer := 1;
  v_device public.device_models;
begin
  if not private.has_permission('catalog.write') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  v_name := private.clean_text(p_name, 120);
  if v_name is null then
    raise exception 'nom obligatoire' using errcode = '22023', hint = 'name_required';
  end if;
  v_family := private.clean_text(p_family, 60);
  if exists (select 1 from public.device_models d
             where private.normalize_search(btrim(d.name)) = private.normalize_search(v_name)
               and d.id is distinct from p_device_id) then
    raise exception 'modèle déjà existant' using errcode = '23505', hint = 'device_exists';
  end if;

  if p_device_id is null then
    v_base := trim(both '-' from regexp_replace(lower(extensions.unaccent(v_name)), '[^a-z0-9]+', '-', 'g'));
    v_base := left(coalesce(nullif(v_base, ''), 'appareil'), 80);
    v_slug := v_base;
    while exists (select 1 from public.device_models where slug = v_slug) loop
      v_n := v_n + 1;
      v_slug := v_base || '-' || v_n;
    end loop;
    insert into public.device_models (slug, name, family, is_demo)
    values (v_slug, v_name, v_family, private.catalog_is_demo())
    returning * into v_device;
  else
    select * into v_device from public.device_models where id = p_device_id for update;
    if not found then
      raise exception 'modèle introuvable' using errcode = 'P0002';
    end if;
    -- Un modèle relevé sur le site officiel garde son nom en démonstration.
    if not v_device.is_demo and private.catalog_is_demo() then
      raise exception 'modèle relevé sur le site officiel' using errcode = 'P0001', hint = 'source_device';
    end if;
    update public.device_models set name = v_name, family = v_family
     where id = p_device_id
    returning * into v_device;
  end if;
  return jsonb_build_object('id', v_device.id, 'slug', v_device.slug, 'is_demo', v_device.is_demo);
end;
$$;
revoke all on function public.catalog_device_save(uuid, text, text) from public, anon;
grant execute on function public.catalog_device_save(uuid, text, text) to authenticated, service_role;

-- p_status null : retirer la ligne (retour à « inconnu »).
create or replace function public.catalog_compatibility_set(
  p_product_id uuid,
  p_expected_version integer,
  p_device_model_id uuid,
  p_status text,
  p_evidence text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.products;
  v_row public.product_compatibility;
  v_evidence text;
  v_demo boolean := private.catalog_is_demo();
  v_version integer;
begin
  v_old := private.catalog_lock_product(p_product_id, p_expected_version);
  if v_old.status = 'archived' then
    raise exception 'produit archivé : le remettre en brouillon d''abord'
      using errcode = 'P0001', hint = 'archived';
  end if;
  if not exists (select 1 from public.device_models where id = p_device_model_id) then
    raise exception 'modèle introuvable' using errcode = '23514', hint = 'invalid_device';
  end if;
  if p_status is not null and p_status not in ('confirmed', 'incompatible') then
    raise exception 'statut invalide' using errcode = '22023', hint = 'invalid_compat_status';
  end if;

  select * into v_row from public.product_compatibility
   where product_id = p_product_id and device_model_id = p_device_model_id
   for update;
  if found and not v_row.is_demo and v_demo then
    raise exception 'déclaration relevée sur le site officiel' using errcode = 'P0001', hint = 'source_compat';
  end if;

  if p_status is null then
    if not found then
      raise exception 'aucune compatibilité à retirer' using errcode = 'P0002';
    end if;
    delete from public.product_compatibility
     where product_id = p_product_id and device_model_id = p_device_model_id;
  else
    v_evidence := private.clean_text(regexp_replace(coalesce(p_evidence, ''), '\s+', ' ', 'g'), 300);
    if v_evidence is null or char_length(v_evidence) < 10 then
      raise exception 'preuve obligatoire' using errcode = '22023', hint = 'evidence_required';
    end if;
    insert into public.product_compatibility
      (product_id, device_model_id, status, evidence, source_url, basis, is_demo, updated_at, updated_by)
    values (p_product_id, p_device_model_id, p_status, v_evidence, null, 'staff_verified', v_demo, now(), auth.uid())
    on conflict (product_id, device_model_id) do update
      set status = excluded.status, evidence = excluded.evidence, source_url = null,
          basis = 'staff_verified', is_demo = excluded.is_demo,
          updated_at = now(), updated_by = excluded.updated_by;
  end if;

  update public.products set version = version + 1 where id = p_product_id
  returning version into v_version;
  perform private.mark_staff_edited(p_product_id, array['compatibility']);
  return jsonb_build_object('id', p_product_id, 'version', v_version);
end;
$$;
revoke all on function public.catalog_compatibility_set(uuid, integer, uuid, text, text) from public, anon;
grant execute on function public.catalog_compatibility_set(uuid, integer, uuid, text, text)
  to authenticated, service_role;

-- La console doit savoir si les modifications sont fictives (verrou des lignes relevées).
create or replace function public.catalog_edits_are_demo()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_permission('catalog.read') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  return private.catalog_is_demo();
end;
$$;
revoke all on function public.catalog_edits_are_demo() from public, anon;
grant execute on function public.catalog_edits_are_demo() to authenticated, service_role;

-- 3. Purge de démonstration : reprend la version de 20261211140000 et efface aussi les
-- compatibilités et modèles d'appareils fictifs.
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

  update public.products set brand_id = null
   where brand_id in (select id from public.brands where is_demo);
  delete from public.brands where is_demo;
  get diagnostics v_brands = row_count;

  -- Un modèle fictif n'a plus que des lignes fictives (déjà effacées) : suppression sûre.
  delete from public.device_models d where d.is_demo
    and not exists (select 1 from public.product_compatibility pc where pc.device_model_id = d.id);
  get diagnostics v_devices = row_count;

  delete from public.delivery_zones where is_demo;
  get diagnostics v_zones = row_count;

  return jsonb_build_object('orders', v_orders, 'customers', v_customers, 'stock_levels', v_stock,
                            'products', v_products, 'delivery_zones', v_zones, 'brands', v_brands,
                            'compatibility', v_compat, 'device_models', v_devices);
end;
$$;
revoke all on function private.purge_demo_data() from public;
grant execute on function private.purge_demo_data() to service_role;
