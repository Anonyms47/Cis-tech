-- =====================================================================
-- CIS-TECH · 0008 · Analytique, audit, démonstration
-- =====================================================================

-- Événements analytiques first-party, sans données personnelles directes.
-- Collecte soumise à une politique de consentement à définir.
create table public.analytics_events (
  id bigint generated always as identity primary key,
  name text not null check (name ~ '^[a-z_]+(\.[a-z_]+)*$'),
  session_id uuid,
  user_id uuid,
  properties jsonb not null default '{}'::jsonb check (jsonb_typeof(properties) = 'object'),
  occurred_at timestamptz not null default now()
);
create index analytics_events_name_idx on public.analytics_events (name, occurred_at desc);

-- Journal d'audit append-only.
create table public.audit_log (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  actor_role text,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  table_name text not null,
  record_id text,
  changed_fields text[],
  -- Valeurs conservées uniquement pour les tables sans données personnelles.
  old_data jsonb,
  new_data jsonb
);
create index audit_log_table_idx on public.audit_log (table_name, occurred_at desc);
create index audit_log_actor_idx on public.audit_log (actor_id, occurred_at desc);

-- TG_ARGV[0] = 'full' (valeurs) | 'keys' (noms de colonnes modifiées seulement, tables à données personnelles).
create or replace function private.audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_mode text := coalesce(tg_argv[0], 'keys');
  v_changed text[];
  v_id text;
begin
  v_id := coalesce(v_new, v_old) ->> coalesce(tg_argv[1], 'id');
  if tg_op = 'UPDATE' then
    select array_agg(key order by key) into v_changed
    from jsonb_each(v_new) n
    where n.value is distinct from v_old -> n.key and key <> 'updated_at';
    if v_changed is null then return new; end if;
  end if;
  insert into public.audit_log (actor_id, actor_role, action, table_name, record_id, changed_fields, old_data, new_data)
  values ((select auth.uid()), (select auth.role()), tg_op, tg_table_name, v_id, v_changed,
          case when v_mode = 'full' then v_old end,
          case when v_mode = 'full' then v_new end);
  return coalesce(new, old);
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['products','product_variants','variant_costs','categories','collections',
                           'brands','promotions','promo_codes','delivery_zones','settings','payments','shipments']
  loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.audit_trigger(''full'')', t || '_audit', t);
  end loop;
  foreach t in array array['orders','customers','return_requests','warranty_claims']
  loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.audit_trigger(''keys'')', t || '_audit', t);
  end loop;
end;
$$;
create trigger staff_members_audit after insert or update or delete on public.staff_members
  for each row execute function private.audit_trigger('full', 'user_id');
create trigger inventory_levels_audit after update on public.inventory_levels
  for each row execute function private.audit_trigger('full', 'variant_id');

alter table public.analytics_events enable row level security;
alter table public.audit_log enable row level security;

create policy analytics_read on public.analytics_events for select to authenticated
  using ((select private.has_permission('reports.view')));
create policy audit_read on public.audit_log for select to authenticated
  using ((select private.has_permission('audit.read')));
-- Append-only : personne (pas même l'équipe) ne modifie ni ne supprime l'audit via l'API.
revoke update, delete, truncate on public.audit_log from anon, authenticated;
revoke update, delete, truncate on public.stock_movements from anon, authenticated;
revoke update, delete, truncate on public.order_status_history from anon, authenticated;

-- ---------------------------------------------------------------------
-- Réinitialisation des données de démonstration (préproduction uniquement).
-- Supprime exclusivement les lignes marquées is_demo. Réservée au serveur.
-- ---------------------------------------------------------------------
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
begin
  if (select auth.role()) is distinct from 'service_role' and current_user <> 'postgres' then
    raise exception 'réservé au serveur' using errcode = '42501';
  end if;

  delete from public.payments where order_id in (select id from public.orders where is_demo);
  delete from public.shipments where order_id in (select id from public.orders where is_demo);
  delete from public.return_requests where order_id in (select id from public.orders where is_demo);
  delete from public.warranty_claims where order_item_id in
    (select oi.id from public.order_items oi join public.orders o on o.id = oi.order_id where o.is_demo);
  delete from public.orders where is_demo;
  get diagnostics v_orders = row_count;
  delete from public.customers where is_demo;
  get diagnostics v_customers = row_count;

  delete from public.stock_movements where variant_id in
    (select v.id from public.product_variants v join public.products p on p.id = v.product_id where p.is_demo);
  delete from public.inventory_levels where variant_id in
    (select v.id from public.product_variants v join public.products p on p.id = v.product_id where p.is_demo);
  delete from public.product_variants where product_id in (select id from public.products where is_demo);
  delete from public.products where is_demo;
  get diagnostics v_products = row_count;
  delete from public.delivery_zones where is_demo;
  get diagnostics v_zones = row_count;

  return jsonb_build_object('orders', v_orders, 'customers', v_customers,
                            'products', v_products, 'delivery_zones', v_zones);
end;
$$;
revoke all on function private.purge_demo_data() from public;
grant execute on function private.purge_demo_data() to service_role;
