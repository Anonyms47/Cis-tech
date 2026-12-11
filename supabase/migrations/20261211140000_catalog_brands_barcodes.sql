-- Marques et codes-barres internes (AD-02, D-053).
--
-- Marques : aucune n'est connue du site officiel ; l'équipe les crée (fictives en
-- démonstration). Plus d'écriture directe : une fonction contrôlée par écriture.
-- Codes-barres : facultatifs ; un GTIN saisi doit avoir une clé de contrôle valide ; un code
-- interne généré est un EAN-13 de préfixe 20 (plage GS1 « diffusion restreinte », réservée
-- à l'usage interne d'une entreprise, jamais présentée comme un code fabricant).

-- 1. Marques -----------------------------------------------------------------------------
alter table public.brands add column is_demo boolean not null default false;
create unique index brands_name_key on public.brands (private.normalize_search(btrim(name)));

drop policy brands_insert on public.brands;
drop policy brands_update on public.brands;
drop policy brands_delete on public.brands;
revoke insert, update, delete, truncate on public.brands from anon, authenticated;

create or replace function public.catalog_brand_save(p_brand_id uuid, p_name text, p_is_active boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_slug text;
  v_base text;
  v_n integer := 1;
  v_brand public.brands;
begin
  if not private.has_permission('catalog.write') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  v_name := private.clean_text(p_name, 80);
  if v_name is null then
    raise exception 'nom obligatoire' using errcode = '22023', hint = 'name_required';
  end if;
  if exists (select 1 from public.brands b
             where private.normalize_search(btrim(b.name)) = private.normalize_search(v_name)
               and b.id is distinct from p_brand_id) then
    raise exception 'marque déjà existante' using errcode = '23505', hint = 'brand_exists';
  end if;

  if p_brand_id is null then
    v_base := trim(both '-' from regexp_replace(lower(extensions.unaccent(v_name)), '[^a-z0-9]+', '-', 'g'));
    v_base := left(coalesce(nullif(v_base, ''), 'marque'), 80);
    v_slug := v_base;
    while exists (select 1 from public.brands where slug = v_slug) loop
      v_n := v_n + 1;
      v_slug := v_base || '-' || v_n;
    end loop;
    insert into public.brands (slug, name, is_active, is_demo)
    values (v_slug, v_name, coalesce(p_is_active, true), private.catalog_is_demo())
    returning * into v_brand;
  else
    -- Le slug reste stable (adresses futures) ; seuls le nom et l'état changent.
    update public.brands
       set name = v_name, is_active = coalesce(p_is_active, is_active), updated_at = now()
     where id = p_brand_id
    returning * into v_brand;
    if not found then
      raise exception 'marque introuvable' using errcode = 'P0002';
    end if;
  end if;
  return jsonb_build_object('id', v_brand.id, 'slug', v_brand.slug, 'is_demo', v_brand.is_demo);
end;
$$;
revoke all on function public.catalog_brand_save(uuid, text, boolean) from public, anon;
grant execute on function public.catalog_brand_save(uuid, text, boolean) to authenticated, service_role;

create or replace function public.catalog_product_set_brand(
  p_product_id uuid,
  p_expected_version integer,
  p_brand_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.products;
  v_version integer;
begin
  v_old := private.catalog_lock_product(p_product_id, p_expected_version);
  if v_old.status = 'archived' then
    raise exception 'produit archivé : le remettre en brouillon d''abord'
      using errcode = 'P0001', hint = 'archived';
  end if;
  if p_brand_id is not null
     and not exists (select 1 from public.brands where id = p_brand_id and is_active) then
    raise exception 'marque invalide' using errcode = '23514', hint = 'invalid_brand';
  end if;
  update public.products set brand_id = p_brand_id, version = version + 1
   where id = p_product_id
  returning version into v_version;
  if v_old.brand_id is distinct from p_brand_id then
    perform private.mark_staff_edited(p_product_id, array['brand']);
  end if;
  return jsonb_build_object('id', p_product_id, 'version', v_version);
end;
$$;
revoke all on function public.catalog_product_set_brand(uuid, integer, uuid) from public, anon;
grant execute on function public.catalog_product_set_brand(uuid, integer, uuid) to authenticated, service_role;

-- 2. Codes-barres ------------------------------------------------------------------------
-- GTIN-8, GTIN-12 (UPC-A), GTIN-13 (EAN-13) ou GTIN-14 avec clé de contrôle modulo 10.
create or replace function private.gtin_valid(p_code text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_sum integer := 0;
  v_len integer;
  i integer;
begin
  if p_code is null or p_code !~ '^([0-9]{8}|[0-9]{12,14})$' then
    return false;
  end if;
  v_len := char_length(p_code);
  -- Poids 3 et 1 en partant de la droite, clé exclue.
  for i in 1 .. v_len - 1 loop
    v_sum := v_sum + substr(p_code, v_len - i, 1)::integer * (case when i % 2 = 1 then 3 else 1 end);
  end loop;
  return (10 - v_sum % 10) % 10 = substr(p_code, v_len, 1)::integer;
end;
$$;

alter table public.product_variants
  add constraint product_variants_barcode_check check (barcode is null or private.gtin_valid(barcode));
create unique index product_variants_barcode_key on public.product_variants (barcode) where barcode is not null;

create sequence private.internal_barcode_seq;

create or replace function private.next_internal_barcode()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_body text;
  v_sum integer;
  v_code text;
  i integer;
begin
  loop
    v_body := '20' || lpad(nextval('private.internal_barcode_seq')::text, 10, '0');
    v_sum := 0;
    for i in 1 .. 12 loop
      v_sum := v_sum + substr(v_body, 13 - i, 1)::integer * (case when i % 2 = 1 then 3 else 1 end);
    end loop;
    v_code := v_body || ((10 - v_sum % 10) % 10)::text;
    exit when not exists (select 1 from public.product_variants where barcode = v_code);
  end loop;
  return v_code;
end;
$$;
revoke all on function private.next_internal_barcode() from public, anon, authenticated;

create or replace function public.catalog_variant_set_barcode(
  p_product_id uuid,
  p_expected_version integer,
  p_variant_id uuid,
  p_barcode text,
  p_generate boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.products;
  v_code text;
  v_version integer;
begin
  v_old := private.catalog_lock_product(p_product_id, p_expected_version);
  if v_old.status = 'archived' then
    raise exception 'produit archivé : le remettre en brouillon d''abord'
      using errcode = 'P0001', hint = 'archived';
  end if;
  if not exists (select 1 from public.product_variants where id = p_variant_id and product_id = p_product_id) then
    raise exception 'variante introuvable' using errcode = 'P0002';
  end if;
  if coalesce(p_generate, false) then
    v_code := private.next_internal_barcode();
  else
    v_code := nullif(regexp_replace(coalesce(p_barcode, ''), '[\s-]', '', 'g'), '');
    if v_code is not null and not private.gtin_valid(v_code) then
      raise exception 'code-barres invalide' using errcode = '22023', hint = 'invalid_barcode';
    end if;
  end if;
  if v_code is not null and exists (select 1 from public.product_variants
                                    where barcode = v_code and id <> p_variant_id) then
    raise exception 'code-barres déjà utilisé' using errcode = '23505', hint = 'barcode_taken';
  end if;
  update public.product_variants set barcode = v_code, updated_at = now() where id = p_variant_id;
  update public.products set version = version + 1 where id = p_product_id
  returning version into v_version;
  return jsonb_build_object('id', p_product_id, 'version', v_version, 'barcode', v_code);
end;
$$;
revoke all on function public.catalog_variant_set_barcode(uuid, integer, uuid, text, boolean) from public, anon;
grant execute on function public.catalog_variant_set_barcode(uuid, integer, uuid, text, boolean)
  to authenticated, service_role;

-- 3. Purge de démonstration : reprend la version de 20261211120000 et efface aussi les
-- marques fictives (les produits conservés qui les citaient perdent la marque).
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

  delete from public.delivery_zones where is_demo;
  get diagnostics v_zones = row_count;

  return jsonb_build_object('orders', v_orders, 'customers', v_customers, 'stock_levels', v_stock,
                            'products', v_products, 'delivery_zones', v_zones, 'brands', v_brands);
end;
$$;
revoke all on function private.purge_demo_data() from public;
grant execute on function private.purge_demo_data() to service_role;
