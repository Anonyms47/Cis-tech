-- Caractéristiques techniques saisies par l'équipe (AD-02 « attributs normalisés », D-056).
--
-- Le site officiel ne publie aucune fiche technique : rien n'est importé ni déduit (ni d'une
-- photo, ni du nom). Une caractéristique est saisie par l'équipe, avec un libellé, une valeur et
-- une unité facultative ; libellé unique par produit (accents et casse ignorés), 40 au plus.
-- En démonstration, elles sont fictives (is_demo), signalées en boutique et purgées.

-- 1. Colonnes et contraintes -----------------------------------------------------------------
alter table public.product_specs
  add column is_demo boolean not null default false,
  add column updated_at timestamptz not null default now(),
  add column updated_by uuid references auth.users (id) on delete set null,
  add constraint product_specs_label_not_blank check (char_length(btrim(label)) > 0),
  add constraint product_specs_value_not_blank check (char_length(btrim(value)) > 0),
  add constraint product_specs_group_check check (char_length(group_name) <= 60);
create unique index product_specs_label_key
  on public.product_specs (product_id, private.normalize_search(btrim(label)));

-- Plus d'écriture directe : fonctions contrôlées uniquement.
drop policy product_specs_insert on public.product_specs;
drop policy product_specs_update on public.product_specs;
drop policy product_specs_delete on public.product_specs;
revoke insert, update, delete, truncate on public.product_specs from anon, authenticated;

-- 2. Fonctions --------------------------------------------------------------------------------
create or replace function private.catalog_spec_for_write(p_product_id uuid, p_spec_id uuid)
returns public.product_specs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_spec public.product_specs;
begin
  select * into v_spec from public.product_specs
   where id = p_spec_id and product_id = p_product_id
   for update;
  if not found then
    raise exception 'caractéristique introuvable' using errcode = 'P0002';
  end if;
  if not v_spec.is_demo and private.catalog_is_demo() then
    raise exception 'caractéristique non fictive' using errcode = 'P0001', hint = 'source_spec';
  end if;
  return v_spec;
end;
$$;
revoke all on function private.catalog_spec_for_write(uuid, uuid) from public, anon, authenticated;

-- Création (p_spec_id null) ou modification d'une caractéristique.
create or replace function public.catalog_spec_save(
  p_product_id uuid,
  p_expected_version integer,
  p_spec_id uuid,
  p_group text,
  p_label text,
  p_value text,
  p_unit text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.products;
  v_group text := nullif(private.clean_text(regexp_replace(coalesce(p_group, ''), '\s+', ' ', 'g'), 60), '');
  v_label text := private.clean_text(regexp_replace(coalesce(p_label, ''), '\s+', ' ', 'g'), 120);
  v_value text := private.clean_text(regexp_replace(coalesce(p_value, ''), '\s+', ' ', 'g'), 500);
  v_unit text := nullif(private.clean_text(regexp_replace(coalesce(p_unit, ''), '\s+', ' ', 'g'), 20), '');
  v_id uuid := p_spec_id;
  v_demo boolean := private.catalog_is_demo();
  v_version integer;
begin
  v_old := private.catalog_lock_product(p_product_id, p_expected_version);
  if v_old.status = 'archived' then
    raise exception 'produit archivé : le remettre en brouillon d''abord'
      using errcode = 'P0001', hint = 'archived';
  end if;
  if v_label is null or v_label = '' then
    raise exception 'libellé obligatoire' using errcode = '22023', hint = 'spec_label_required';
  end if;
  if v_value is null or v_value = '' then
    raise exception 'valeur obligatoire' using errcode = '22023', hint = 'spec_value_required';
  end if;
  if exists (select 1 from public.product_specs
              where product_id = p_product_id
                and private.normalize_search(btrim(label)) = private.normalize_search(v_label)
                and id is distinct from p_spec_id) then
    raise exception 'libellé déjà utilisé' using errcode = '23505', hint = 'spec_exists';
  end if;

  if p_spec_id is null then
    if (select count(*) from public.product_specs where product_id = p_product_id) >= 40 then
      raise exception 'trop de caractéristiques' using errcode = 'P0001', hint = 'too_many_specs';
    end if;
    insert into public.product_specs (product_id, group_name, label, value, unit, position, is_demo, updated_by)
    values (p_product_id, v_group, v_label, v_value, v_unit,
            coalesce((select max(position) + 1 from public.product_specs where product_id = p_product_id), 0),
            v_demo, auth.uid())
    returning id into v_id;
  else
    perform private.catalog_spec_for_write(p_product_id, p_spec_id);
    update public.product_specs
       set group_name = v_group, label = v_label, value = v_value, unit = v_unit,
           updated_at = now(), updated_by = auth.uid()
     where id = p_spec_id;
  end if;

  update public.products set version = version + 1 where id = p_product_id
  returning version into v_version;
  perform private.mark_staff_edited(p_product_id, array['specs']);
  return jsonb_build_object('id', v_id, 'version', v_version, 'is_demo', v_demo);
end;
$$;
revoke all on function public.catalog_spec_save(uuid, integer, uuid, text, text, text, text) from public, anon;
grant execute on function public.catalog_spec_save(uuid, integer, uuid, text, text, text, text) to authenticated, service_role;

-- Déplacement (p_move -1 / 1) ou suppression (p_move null).
create or replace function public.catalog_spec_remove_or_move(
  p_product_id uuid,
  p_expected_version integer,
  p_spec_id uuid,
  p_move integer
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_spec public.product_specs;
  v_neighbor public.product_specs;
  v_version integer;
begin
  perform private.catalog_lock_product(p_product_id, p_expected_version);
  v_spec := private.catalog_spec_for_write(p_product_id, p_spec_id);
  if p_move is null then
    delete from public.product_specs where id = p_spec_id;
  elsif p_move in (-1, 1) then
    select * into v_neighbor from public.product_specs
     where product_id = p_product_id
       and case when p_move < 0 then position < v_spec.position else position > v_spec.position end
     order by case when p_move < 0 then -position else position end
     limit 1
     for update;
    if not found then
      raise exception 'déjà en bout de liste' using errcode = 'P0001', hint = 'spec_edge';
    end if;
    if not v_neighbor.is_demo and private.catalog_is_demo() then
      raise exception 'caractéristique non fictive' using errcode = 'P0001', hint = 'source_spec';
    end if;
    update public.product_specs set position = v_neighbor.position, updated_at = now() where id = v_spec.id;
    update public.product_specs set position = v_spec.position, updated_at = now() where id = v_neighbor.id;
  else
    raise exception 'déplacement invalide' using errcode = '22023';
  end if;
  update public.products set version = version + 1 where id = p_product_id
  returning version into v_version;
  perform private.mark_staff_edited(p_product_id, array['specs']);
  return jsonb_build_object('id', p_product_id, 'version', v_version);
end;
$$;
revoke all on function public.catalog_spec_remove_or_move(uuid, integer, uuid, integer) from public, anon;
grant execute on function public.catalog_spec_remove_or_move(uuid, integer, uuid, integer) to authenticated, service_role;

-- 3. Purge de démonstration : reprend la version de 20261211180000 et efface aussi les
-- caractéristiques fictives.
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
  v_specs integer;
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

  delete from public.product_specs where is_demo;
  get diagnostics v_specs = row_count;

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
                            'compatibility', v_compat, 'device_models', v_devices, 'images', v_images,
                            'specs', v_specs);
end;
$$;
revoke all on function private.purge_demo_data() from public;
grant execute on function private.purge_demo_data() to service_role;
