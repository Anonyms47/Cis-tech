-- =====================================================================
-- CIS-TECH · 0007 · Promotions, favoris, retours, garanties
-- Les règles de cumul, d'arrondi et d'éligibilité des promotions sont
-- INCONNUES (docs/BUSINESS_RULES.md) : seul le stockage est préparé.
-- =====================================================================

create type public.promotion_kind as enum ('percentage', 'fixed_amount', 'free_delivery');
create type public.request_status as enum ('submitted', 'under_review', 'approved', 'rejected', 'completed');

create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind public.promotion_kind not null,
  -- percentage : points de base (1 = 0,01 %, 10000 = 100 %) ; fixed_amount : F CFA.
  value bigint not null check (value >= 0),
  min_subtotal_xof public.amount_xof,
  starts_at timestamptz not null,
  ends_at timestamptz,
  is_active boolean not null default false,
  usage_limit integer check (usage_limit > 0),
  per_customer_limit integer check (per_customer_limit > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at),
  check (kind <> 'percentage' or value between 1 and 10000),
  check (kind <> 'free_delivery' or value = 0)
);

create table public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  promotion_id uuid not null references public.promotions (id) on delete cascade,
  code extensions.citext not null unique check (code ~ '^[A-Za-z0-9_-]{3,32}$'),
  usage_limit integer check (usage_limit > 0),
  times_used integer not null default 0 check (times_used >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (usage_limit is null or times_used <= usage_limit)
);

create table public.wishlist_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create table public.return_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  status public.request_status not null default 'submitted',
  reason text not null check (char_length(reason) between 5 and 2000),
  resolution_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index return_requests_order_idx on public.return_requests (order_id);

create table public.return_items (
  return_id uuid not null references public.return_requests (id) on delete cascade,
  order_item_id uuid not null references public.order_items (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  primary key (return_id, order_item_id)
);

create table public.warranty_claims (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.order_items (id) on delete restrict,
  status public.request_status not null default 'submitted',
  issue_description text not null check (char_length(issue_description) between 10 and 2000),
  resolution_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index warranty_claims_item_idx on public.warranty_claims (order_item_id);

create trigger promotions_updated_at before update on public.promotions for each row execute function private.set_updated_at();
create trigger return_requests_updated_at before update on public.return_requests for each row execute function private.set_updated_at();
create trigger warranty_claims_updated_at before update on public.warranty_claims for each row execute function private.set_updated_at();

create or replace function private.owns_order_item(p_order_item_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.order_items oi where oi.id = p_order_item_id and private.owns_order(oi.order_id)
  );
$$;
revoke all on function private.owns_order_item(uuid) from public;
grant execute on function private.owns_order_item(uuid) to authenticated, service_role;

alter table public.promotions enable row level security;
alter table public.promo_codes enable row level security;
alter table public.wishlist_items enable row level security;
alter table public.return_requests enable row level security;
alter table public.return_items enable row level security;
alter table public.warranty_claims enable row level security;

-- Promotions et codes : équipe uniquement (pas d'énumération publique des codes).
create policy promotions_staff on public.promotions for all to authenticated
  using ((select private.has_permission('promotions.manage')))
  with check ((select private.has_permission('promotions.manage')));
create policy promo_codes_staff on public.promo_codes for all to authenticated
  using ((select private.has_permission('promotions.manage')))
  with check ((select private.has_permission('promotions.manage')));

create policy wishlist_owner on public.wishlist_items for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Retours / garanties : le client crée et lit les siennes ; l'équipe traite.
create policy returns_read on public.return_requests for select to authenticated
  using (private.owns_order(order_id) or (select private.has_permission('warranties.manage')));
create policy returns_create on public.return_requests for insert to authenticated
  with check (private.owns_order(order_id) and status = 'submitted' and resolution_note is null);
create policy returns_staff_update on public.return_requests for update to authenticated
  using ((select private.has_permission('warranties.manage')))
  with check ((select private.has_permission('warranties.manage')));

create policy return_items_read on public.return_items for select to authenticated
  using (exists (select 1 from public.return_requests r where r.id = return_id
                 and (private.owns_order(r.order_id) or (select private.has_permission('warranties.manage')))));
create policy return_items_create on public.return_items for insert to authenticated
  with check (private.owns_order_item(order_item_id));

create policy warranty_read on public.warranty_claims for select to authenticated
  using (private.owns_order_item(order_item_id) or (select private.has_permission('warranties.manage')));
create policy warranty_create on public.warranty_claims for insert to authenticated
  with check (private.owns_order_item(order_item_id) and status = 'submitted' and resolution_note is null);
create policy warranty_staff_update on public.warranty_claims for update to authenticated
  using ((select private.has_permission('warranties.manage')))
  with check ((select private.has_permission('warranties.manage')));
