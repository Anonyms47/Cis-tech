-- =====================================================================
-- CIS-TECH · 0004 · Stocks
-- Hypothèse documentée : un seul lieu de stockage (à confirmer).
-- Invariants garantis par la base, pas par l'application :
--   0 <= reserved <= on_hand ; toute variation de on_hand est journalisée.
-- La survente est impossible : la réservation est une mise à jour
-- conditionnelle atomique (verrou de ligne implicite).
-- =====================================================================

create type public.stock_movement_reason as enum (
  'initial', 'purchase_receipt', 'sale', 'customer_return', 'adjustment', 'damage', 'correction'
);

create table public.inventory_levels (
  variant_id uuid primary key references public.product_variants (id) on delete restrict,
  on_hand integer not null default 0 check (on_hand >= 0),
  reserved integer not null default 0 check (reserved >= 0),
  available integer generated always as (on_hand - reserved) stored,
  updated_at timestamptz not null default now(),
  check (reserved <= on_hand)
);

-- Journal append-only des variations de stock physique.
create table public.stock_movements (
  id bigint generated always as identity primary key,
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  quantity_delta integer not null check (quantity_delta <> 0),
  resulting_on_hand integer not null check (resulting_on_hand >= 0),
  reason public.stock_movement_reason not null,
  order_id uuid,
  note text check (char_length(note) <= 500),
  actor_id uuid,
  created_at timestamptz not null default now()
);
create index stock_movements_variant_idx on public.stock_movements (variant_id, created_at desc);

create trigger inventory_levels_updated_at before update on public.inventory_levels
  for each row execute function private.set_updated_at();

-- Mouvement de stock physique, atomique et journalisé (équipe : inventory.adjust).
create or replace function public.apply_stock_movement(
  p_variant_id uuid,
  p_delta integer,
  p_reason public.stock_movement_reason,
  p_note text default null,
  p_order_id uuid default null
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_on_hand integer;
begin
  -- Appel direct par l'équipe : permission requise. Le rôle service_role (serveur) est autorisé.
  if (select auth.role()) is distinct from 'service_role'
     and not private.has_permission('inventory.adjust') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  if p_delta = 0 then
    raise exception 'mouvement nul interdit' using errcode = '22023';
  end if;

  insert into public.inventory_levels (variant_id) values (p_variant_id)
  on conflict (variant_id) do nothing;

  update public.inventory_levels
     set on_hand = on_hand + p_delta
   where variant_id = p_variant_id
  returning on_hand into v_on_hand;
  -- Les contraintes CHECK rejettent on_hand < 0 ou on_hand < reserved.

  insert into public.stock_movements (variant_id, quantity_delta, resulting_on_hand, reason, note, order_id, actor_id)
  values (p_variant_id, p_delta, v_on_hand, p_reason, p_note, p_order_id, (select auth.uid()));
  return v_on_hand;
end;
$$;

-- Réservation pour une commande en cours : échoue proprement si le disponible est insuffisant.
create or replace function private.reserve_stock(p_variant_id uuid, p_quantity integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_found boolean;
begin
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'quantité invalide' using errcode = '22023';
  end if;
  update public.inventory_levels
     set reserved = reserved + p_quantity
   where variant_id = p_variant_id
     and on_hand - reserved >= p_quantity
  returning true into v_found;
  return coalesce(v_found, false);
end;
$$;

create or replace function private.release_stock(p_variant_id uuid, p_quantity integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'quantité invalide' using errcode = '22023';
  end if;
  update public.inventory_levels
     set reserved = reserved - p_quantity
   where variant_id = p_variant_id;
  -- CHECK (reserved >= 0) empêche une libération excédentaire.
end;
$$;

revoke all on function public.apply_stock_movement(uuid, integer, public.stock_movement_reason, text, uuid) from public, anon;
grant execute on function public.apply_stock_movement(uuid, integer, public.stock_movement_reason, text, uuid) to authenticated, service_role;
revoke all on function private.reserve_stock(uuid, integer) from public;
revoke all on function private.release_stock(uuid, integer) from public;
grant execute on function private.reserve_stock(uuid, integer) to service_role;
grant execute on function private.release_stock(uuid, integer) to service_role;

-- Disponibilité publique SANS divulguer les quantités exactes.
-- Le seuil « stock limité » est un paramètre commercial (settings) encore inconnu.
create or replace function public.get_variant_availability(p_variant_ids uuid[])
returns table (variant_id uuid, availability text)
language sql
stable
security definer
set search_path = ''
as $$
  select v.id,
         case
           when coalesce(il.available, 0) <= 0 then 'out_of_stock'
           when il.available <= coalesce(
             (select (value #>> '{}')::integer from public.settings
               where key = 'inventory.low_stock_threshold' and jsonb_typeof(value) = 'number'), 0)
             then 'low_stock'
           else 'in_stock'
         end
  from public.product_variants v
  left join public.inventory_levels il on il.variant_id = v.id
  where v.id = any (p_variant_ids)
    and v.status = 'active'
    and private.is_product_visible(v.product_id);
$$;

grant execute on function public.get_variant_availability(uuid[]) to anon, authenticated, service_role;

alter table public.inventory_levels enable row level security;
alter table public.stock_movements enable row level security;

create policy inventory_read on public.inventory_levels for select to authenticated
  using ((select private.has_permission('inventory.read')));
create policy stock_movements_read on public.stock_movements for select to authenticated
  using ((select private.has_permission('inventory.read')));
-- Aucune politique d'écriture : seules les fonctions ci-dessus modifient les stocks.
