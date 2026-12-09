-- =====================================================================
-- CIS-TECH · 0006 · Commandes, paiements, livraisons
-- * Les prix sont FIGÉS dans la commande à sa création (copie des données
--   commerciales applicables) : un changement de catalogue n'altère jamais
--   une commande existante.
-- * Aucun client ne peut créer ni modifier directement une commande : la
--   création passera par une fonction serveur qui recalcule les prix depuis
--   le catalogue (anti-manipulation des prix — phase « commande »).
-- * Totaux vérifiés par contraintes.
-- =====================================================================

create type public.order_status as enum (
  'pending', 'confirmed', 'preparing', 'out_for_delivery', 'delivered', 'cancelled', 'returned'
);
create type public.order_channel as enum ('web', 'whatsapp');
create type public.payment_method as enum ('cash_on_delivery', 'wave', 'orange_money');
create type public.payment_status as enum ('pending', 'paid', 'failed', 'refunded', 'partially_refunded', 'cancelled');
create type public.shipment_status as enum ('pending', 'scheduled', 'out_for_delivery', 'delivered', 'failed', 'returned');

create sequence public.order_number_seq;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique
    default ('CT-' || to_char(now() at time zone 'Africa/Dakar', 'YYYY') || '-' ||
             lpad(nextval('public.order_number_seq')::text, 6, '0')),
  customer_id uuid not null references public.customers (id) on delete restrict,
  status public.order_status not null default 'pending',
  channel public.order_channel not null default 'web',
  -- Copie figée des coordonnées au moment de la commande.
  contact_name text not null,
  contact_phone public.phone_e164 not null,
  contact_email extensions.citext,
  delivery_zone_id uuid references public.delivery_zones (id) on delete set null,
  delivery_zone_name text,
  delivery_address jsonb not null check (jsonb_typeof(delivery_address) = 'object'),
  -- Montants figés (F CFA).
  subtotal_xof public.amount_xof not null,
  discount_xof public.amount_xof not null default 0,
  delivery_fee_xof public.amount_xof not null default 0,
  total_xof public.amount_xof not null,
  promo_code text,
  customer_note text check (char_length(customer_note) <= 1000),
  is_demo boolean not null default false,
  placed_at timestamptz not null default now(),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (discount_xof <= subtotal_xof),
  check (total_xof = subtotal_xof - discount_xof + delivery_fee_xof),
  check (status <> 'cancelled' or cancelled_at is not null)
);
create index orders_customer_idx on public.orders (customer_id, placed_at desc);
create index orders_status_idx on public.orders (status, placed_at desc);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete set null,
  -- Copie figée des informations commerciales.
  product_name text not null,
  variant_name text not null,
  sku text not null,
  unit_price_xof public.amount_xof not null check (unit_price_xof > 0),
  quantity integer not null check (quantity between 1 and 999),
  line_total_xof bigint generated always as (unit_price_xof * quantity) stored,
  warranty_months integer,
  created_at timestamptz not null default now()
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_variant_idx on public.order_items (variant_id);

create table public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  from_status public.order_status,
  to_status public.order_status not null,
  actor_id uuid,
  note text,
  created_at timestamptz not null default now()
);
create index order_status_history_order_idx on public.order_status_history (order_id, created_at);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  method public.payment_method not null,
  status public.payment_status not null default 'pending',
  amount_xof public.amount_xof not null check (amount_xof > 0),
  -- Prestataire (Wave, Orange Money) : uniquement après confirmation des comptes marchands.
  provider_reference text unique,
  idempotency_key text not null unique,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'paid' or paid_at is not null)
);
create index payments_order_idx on public.payments (order_id);

create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  status public.shipment_status not null default 'pending',
  courier_name text,
  scheduled_for timestamptz,
  delivered_at timestamptz,
  tracking_note text check (char_length(tracking_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'delivered' or delivered_at is not null)
);
create index shipments_order_idx on public.shipments (order_id);

create trigger orders_updated_at before update on public.orders for each row execute function private.set_updated_at();
create trigger payments_updated_at before update on public.payments for each row execute function private.set_updated_at();
create trigger shipments_updated_at before update on public.shipments for each row execute function private.set_updated_at();

-- Historique automatique des statuts.
create or replace function private.track_order_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.order_status_history (order_id, from_status, to_status, actor_id)
    values (new.id, null, new.status, (select auth.uid()));
  elsif new.status is distinct from old.status then
    insert into public.order_status_history (order_id, from_status, to_status, actor_id)
    values (new.id, old.status, new.status, (select auth.uid()));
  end if;
  return new;
end;
$$;
create trigger orders_track_status after insert or update of status on public.orders
  for each row execute function private.track_order_status();

-- Les montants et lignes d'une commande sont immuables une fois créée.
create or replace function private.freeze_order_amounts()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.subtotal_xof, new.discount_xof, new.delivery_fee_xof, new.total_xof, new.customer_id, new.is_demo)
     is distinct from
     (old.subtotal_xof, old.discount_xof, old.delivery_fee_xof, old.total_xof, old.customer_id, old.is_demo) then
    raise exception 'les montants d''une commande sont figés' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger orders_freeze_amounts before update on public.orders
  for each row execute function private.freeze_order_amounts();

create or replace function private.freeze_order_items()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'les lignes de commande sont immuables' using errcode = '42501';
end;
$$;
create trigger order_items_immutable before update on public.order_items
  for each row execute function private.freeze_order_items();

create or replace function private.owns_order(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.orders o
    join public.customers c on c.id = o.customer_id
    where o.id = p_order_id and c.user_id = (select auth.uid())
  );
$$;
revoke all on function private.owns_order(uuid) from public;
grant execute on function private.owns_order(uuid) to authenticated, service_role;

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.payments enable row level security;
alter table public.shipments enable row level security;

-- Lecture : le client propriétaire ou l'équipe autorisée. AUCUNE écriture client.
create policy orders_read on public.orders for select to authenticated
  using (private.owns_customer(customer_id) or (select private.has_permission('orders.read')));
create policy orders_staff_update on public.orders for update to authenticated
  using ((select private.has_permission('orders.manage')))
  with check ((select private.has_permission('orders.manage')));

create policy order_items_read on public.order_items for select to authenticated
  using (private.owns_order(order_id) or (select private.has_permission('orders.read')));
create policy order_status_history_read on public.order_status_history for select to authenticated
  using (private.owns_order(order_id) or (select private.has_permission('orders.read')));
create policy payments_read on public.payments for select to authenticated
  using (private.owns_order(order_id) or (select private.has_permission('orders.read')));
create policy shipments_read on public.shipments for select to authenticated
  using (private.owns_order(order_id) or (select private.has_permission('orders.read')));

create policy payments_staff_write on public.payments for update to authenticated
  using ((select private.has_permission('orders.manage')))
  with check ((select private.has_permission('orders.manage')));
create policy shipments_staff_write on public.shipments for all to authenticated
  using ((select private.has_permission('orders.manage')))
  with check ((select private.has_permission('orders.manage')));
