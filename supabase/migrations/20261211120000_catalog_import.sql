-- Import du catalogue CSV/XLSX (AD-02, D-051).
--
-- Parcours imposé par le cahier des charges : zone d'attente → validation → aperçu →
-- confirmation → application. Le fichier analysé est conservé (cellules texte, 1 000 lignes
-- au plus) dans `catalog_import_batches` ; le serveur recalcule le plan sur l'état COURANT
-- du catalogue à chaque aperçu et à la confirmation (empreinte comparée) ; l'application
-- passe par les fonctions `catalog_*` (mêmes règles, mêmes verrous de version) dans UNE
-- transaction : tout ou rien. Rejouer un lot déjà appliqué ne refait rien (reprise sûre).

create table public.catalog_import_batches (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null,
  file_name text not null check (char_length(file_name) between 1 and 200),
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  file_kind text not null check (file_kind in ('csv', 'xlsx')),
  headers jsonb not null check (jsonb_typeof(headers) = 'array'),
  rows jsonb not null check (jsonb_typeof(rows) = 'array'),
  row_count integer not null check (row_count between 1 and 1000),
  mapping jsonb not null default '{}'::jsonb check (jsonb_typeof(mapping) = 'object'),
  status text not null default 'staged' check (status in ('staged', 'applied')),
  plan_hash text check (plan_hash is null or plan_hash ~ '^[0-9a-f]{64}$'),
  report jsonb,
  is_demo boolean not null,
  created_at timestamptz not null default now(),
  applied_at timestamptz,
  applied_by uuid,
  check ((status = 'applied') = (applied_at is not null)),
  check ((status = 'applied') = (plan_hash is not null and report is not null))
);
create index catalog_import_batches_created_idx on public.catalog_import_batches (created_at desc);

alter table public.catalog_import_batches enable row level security;
create policy catalog_import_batches_read on public.catalog_import_batches for select to authenticated
  using ((select private.has_permission('catalog.write')));
revoke all on public.catalog_import_batches from anon, authenticated;
grant select on public.catalog_import_batches to authenticated;
grant all on public.catalog_import_batches to service_role;

-- 1. Dépôt d'un fichier analysé (cellules texte uniquement).
create or replace function public.catalog_import_stage(
  p_file_name text,
  p_file_sha256 text,
  p_file_kind text,
  p_headers jsonb,
  p_rows jsonb,
  p_mapping jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer;
begin
  if not private.has_permission('catalog.write') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  if jsonb_typeof(p_headers) is distinct from 'array' or jsonb_typeof(p_rows) is distinct from 'array'
     or jsonb_typeof(p_mapping) is distinct from 'object' then
    raise exception 'données invalides' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_rows);
  if v_count < 1 or v_count > 1000 or jsonb_array_length(p_headers) > 50 then
    raise exception 'fichier hors limites' using errcode = '22023', hint = 'too_many_rows';
  end if;
  -- Chaque ligne est un tableau de cellules texte (au plus 50 colonnes, 10 000 caractères).
  if exists (
    select 1 from jsonb_array_elements(p_rows) r
    where jsonb_typeof(r) <> 'array' or jsonb_array_length(r) > 50
       or exists (select 1 from jsonb_array_elements(r) c
                  where jsonb_typeof(c) <> 'string' or char_length(c #>> '{}') > 10000)
  ) or exists (select 1 from jsonb_array_elements(p_headers) h where jsonb_typeof(h) <> 'string') then
    raise exception 'cellules invalides' using errcode = '22023';
  end if;

  -- Les lots non appliqués expirent après 7 jours (aucune donnée personnelle, mais pas d'accumulation).
  delete from public.catalog_import_batches
   where status = 'staged' and created_at < now() - interval '7 days';

  insert into public.catalog_import_batches
    (created_by, file_name, file_sha256, file_kind, headers, rows, row_count, mapping, is_demo)
  values ((select auth.uid()), left(btrim(p_file_name), 200), p_file_sha256, p_file_kind, p_headers,
          p_rows, v_count, p_mapping, private.catalog_is_demo())
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.catalog_import_stage(text, text, text, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.catalog_import_stage(text, text, text, jsonb, jsonb, jsonb)
  to authenticated, service_role;

-- 2. Association des colonnes (lot encore en attente).
create or replace function public.catalog_import_set_mapping(p_batch_id uuid, p_mapping jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_permission('catalog.write') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  if jsonb_typeof(p_mapping) is distinct from 'object' then
    raise exception 'données invalides' using errcode = '22023';
  end if;
  update public.catalog_import_batches set mapping = p_mapping
   where id = p_batch_id and status = 'staged';
  if not found then
    raise exception 'lot introuvable ou déjà appliqué' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.catalog_import_set_mapping(uuid, jsonb) from public, anon;
grant execute on function public.catalog_import_set_mapping(uuid, jsonb) to authenticated, service_role;

-- 3. Application : tout ou rien, idempotente par lot.
create or replace function public.catalog_import_apply(
  p_batch_id uuid,
  p_plan_hash text,
  p_operations jsonb,
  p_report jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch public.catalog_import_batches;
  v_op jsonb;
  v_variant jsonb;
  v_result jsonb;
  v_product uuid;
  v_version integer;
  v_default uuid;
  v_first boolean;
  v_created jsonb := '[]'::jsonb;
  v_updated jsonb := '[]'::jsonb;
begin
  if not private.has_permission('catalog.write') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  if p_plan_hash !~ '^[0-9a-f]{64}$' or jsonb_typeof(p_operations) is distinct from 'array'
     or jsonb_typeof(p_report) is distinct from 'object' then
    raise exception 'données invalides' using errcode = '22023';
  end if;

  select * into v_batch from public.catalog_import_batches where id = p_batch_id for update;
  if not found then
    raise exception 'lot introuvable' using errcode = 'P0002';
  end if;
  if v_batch.status = 'applied' then
    -- Reprise sûre : un double envoi de la même confirmation ne refait rien.
    if v_batch.plan_hash = p_plan_hash then
      return v_batch.report || jsonb_build_object('replayed', true);
    end if;
    raise exception 'lot déjà appliqué' using errcode = 'P0001', hint = 'already_applied';
  end if;

  for v_op in select * from jsonb_array_elements(p_operations) loop
    if v_op ->> 'kind' = 'create' then
      v_first := true;
      for v_variant in select * from jsonb_array_elements(v_op -> 'variants') loop
        if v_first then
          v_result := public.catalog_product_create(
            (v_op -> 'product') || jsonb_build_object(
              'price_xof', v_variant -> 'price_xof',
              'variant_name', v_variant ->> 'name',
              'sku', coalesce(v_variant ->> 'sku', '')));
          v_product := (v_result ->> 'id')::uuid;
          v_version := (v_result ->> 'version')::integer;
          v_created := v_created || jsonb_build_object('id', v_product, 'slug', v_result ->> 'slug',
                                                       'lines', v_op -> 'lines');
          -- Prix barré ou statut de la première variante : même fonction que l'édition.
          if jsonb_typeof(v_variant -> 'compare_at_price_xof') = 'number'
             or v_variant ->> 'status' = 'archived' then
            select id into v_default from public.product_variants
             where product_id = v_product and is_default;
            v_result := public.catalog_variant_save(v_product, v_version, v_default, v_variant - 'sku');
            v_version := (v_result ->> 'version')::integer;
          end if;
          v_first := false;
        else
          v_result := public.catalog_variant_save(v_product, v_version, null, v_variant);
          v_version := (v_result ->> 'version')::integer;
        end if;
      end loop;
    elsif v_op ->> 'kind' = 'update' then
      v_product := (v_op ->> 'productId')::uuid;
      v_version := (v_op ->> 'expectedVersion')::integer;
      if jsonb_typeof(v_op -> 'product') = 'object' then
        v_result := public.catalog_product_update(v_product, v_version, v_op -> 'product');
        v_version := (v_result ->> 'version')::integer;
      end if;
      for v_variant in select * from jsonb_array_elements(v_op -> 'variants') loop
        v_result := public.catalog_variant_save(v_product, v_version,
                                                (v_variant ->> 'variantId')::uuid, v_variant -> 'payload');
        v_version := (v_result ->> 'version')::integer;
      end loop;
      v_updated := v_updated || jsonb_build_object('id', v_product, 'lines', v_op -> 'lines');
    else
      raise exception 'opération inconnue' using errcode = '22023';
    end if;
  end loop;

  v_result := p_report || jsonb_build_object('created', v_created, 'updated', v_updated,
                                             'applied_at', now());
  update public.catalog_import_batches
     set status = 'applied', plan_hash = p_plan_hash, report = v_result,
         applied_at = now(), applied_by = (select auth.uid())
   where id = p_batch_id;
  return v_result;
end;
$$;
revoke all on function public.catalog_import_apply(uuid, text, jsonb, jsonb) from public, anon;
grant execute on function public.catalog_import_apply(uuid, text, jsonb, jsonb) to authenticated, service_role;

-- Purge de démonstration : reprend la version précédente, efface aussi les lots d'import
-- fictifs, et archive (au lieu de supprimer) un produit fictif cité par une commande conservée.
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

  -- Stocks fictifs : journal et niveaux des variantes dont le stock est de démonstration.
  delete from public.stock_movements where variant_id in
    (select variant_id from public.inventory_levels where is_demo)
    or variant_id in (select v.id from public.product_variants v join public.products p on p.id = v.product_id where p.is_demo);
  delete from public.inventory_levels where is_demo or variant_id in
    (select v.id from public.product_variants v join public.products p on p.id = v.product_id where p.is_demo);
  get diagnostics v_stock = row_count;
  delete from public.variant_costs where is_demo;

  delete from public.catalog_import_batches where is_demo;
  -- Un produit fictif encore cité par une commande conservée (non fictive) n'est pas
  -- supprimé : les lignes de commande sont immuables et gardent leur référence. Il est
  -- archivé (retiré de la boutique) ; les autres produits fictifs sont supprimés.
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
  delete from public.delivery_zones where is_demo;
  get diagnostics v_zones = row_count;

  return jsonb_build_object('orders', v_orders, 'customers', v_customers, 'stock_levels', v_stock,
                            'products', v_products, 'delivery_zones', v_zones);
end;
$$;
revoke all on function private.purge_demo_data() from public;
grant execute on function private.purge_demo_data() to service_role;
