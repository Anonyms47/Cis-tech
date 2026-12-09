-- =====================================================================
-- CIS-TECH · 0005 · Clients et livraison
-- Achat sans compte : un client peut exister sans user_id (commande invitée).
-- Données personnelles minimales ; aucune donnée réelle en démonstration.
-- =====================================================================

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  full_name text not null check (char_length(full_name) between 2 and 120),
  phone public.phone_e164 not null,
  email extensions.citext check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  marketing_consent boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index customers_phone_idx on public.customers (phone);

create table public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  slug public.slug not null unique,
  name text not null,
  description text,
  -- Quartiers couverts (ex. Plateau, Médina…) : à définir avec CIS-TECH.
  districts text[] not null default '{}',
  -- Tarif inconnu = NULL ; une zone ne peut être active sans tarif.
  fee_xof public.amount_xof,
  estimated_delay text,
  is_active boolean not null default false,
  is_demo boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not is_active or fee_xof is not null)
);

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  label text check (char_length(label) <= 60),
  recipient_name text not null check (char_length(recipient_name) between 2 and 120),
  phone public.phone_e164 not null,
  delivery_zone_id uuid references public.delivery_zones (id) on delete set null,
  city text not null default 'Dakar',
  district text check (char_length(district) <= 120),
  street text check (char_length(street) <= 250),
  -- À Dakar, le point de repère est souvent plus utile que l'adresse postale.
  landmark text check (char_length(landmark) <= 250),
  instructions text check (char_length(instructions) <= 500),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index addresses_customer_idx on public.addresses (customer_id);
create unique index addresses_one_default_idx on public.addresses (customer_id) where is_default;

create trigger customers_updated_at before update on public.customers for each row execute function private.set_updated_at();
create trigger delivery_zones_updated_at before update on public.delivery_zones for each row execute function private.set_updated_at();
create trigger addresses_updated_at before update on public.addresses for each row execute function private.set_updated_at();

create or replace function private.owns_customer(p_customer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.customers where id = p_customer_id and user_id = (select auth.uid())
  );
$$;
revoke all on function private.owns_customer(uuid) from public;
grant execute on function private.owns_customer(uuid) to authenticated, service_role;

alter table public.customers enable row level security;
alter table public.delivery_zones enable row level security;
alter table public.addresses enable row level security;

-- Clients : accès à SA fiche uniquement ; création côté serveur (commande) ou par l'équipe.
create policy customers_select on public.customers for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_permission('customers.read')));
create policy customers_update on public.customers for update to authenticated
  using (user_id = (select auth.uid()) or (select private.has_permission('customers.manage')))
  with check (user_id = (select auth.uid()) or (select private.has_permission('customers.manage')));
create policy customers_insert_staff on public.customers for insert to authenticated
  with check ((select private.has_permission('customers.manage')));

create policy addresses_owner_all on public.addresses for all to authenticated
  using (private.owns_customer(customer_id) or (select private.has_permission('customers.manage')))
  with check (private.owns_customer(customer_id) or (select private.has_permission('customers.manage')));
create policy addresses_staff_read on public.addresses for select to authenticated
  using ((select private.has_permission('customers.read')));

create policy delivery_zones_read on public.delivery_zones for select to anon, authenticated
  using (is_active or (select private.has_permission('delivery.manage')));
create policy delivery_zones_write on public.delivery_zones for all to authenticated
  using ((select private.has_permission('delivery.manage')))
  with check ((select private.has_permission('delivery.manage')));

-- Empêche un client de se rattacher à la fiche d'un autre ou de changer de compte.
create or replace function private.protect_customer_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id and not private.has_permission('customers.manage')
     and (select auth.role()) is distinct from 'service_role' then
    raise exception 'modification du compte lié interdite' using errcode = '42501';
  end if;
  if new.is_demo is distinct from old.is_demo and (select auth.role()) is distinct from 'service_role' then
    raise exception 'is_demo non modifiable' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger customers_protect_identity before update on public.customers
  for each row execute function private.protect_customer_identity();
