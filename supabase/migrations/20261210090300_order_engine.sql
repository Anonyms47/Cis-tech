-- =====================================================================
-- CIS-TECH · 0013 · Moteur de commande unique (spécification 05 ; D-029)
--
-- Un seul moteur pour la boutique, WhatsApp assisté, la vente rapide et l'IA :
--   private.place_order()      création idempotente, prix recalculés en base
--   public.order_transition()  transitions autorisées, effets de stock atomiques
--
-- Trois axes d'état indépendants (CO-02) :
--   commercial  : request → confirmed → closed ; cancelled ; dispute
--   fulfillment : unprepared → preparing → ready → shipped → delivered
--                 shipped → failed → shipped (reprogrammée) | returned (retour physique)
--                 delivered → returning → returned
--   payment     : unpaid → pending → partial → paid → refunding → (partially_)refunded ; failed
-- L'ancienne colonne `status` (0006) est conservée, dérivée automatiquement.
-- =====================================================================

create type public.order_commercial_status as enum ('request', 'confirmed', 'cancelled', 'closed', 'dispute');
create type public.order_fulfillment_status as enum (
  'unprepared', 'preparing', 'ready', 'shipped', 'delivered', 'failed', 'returning', 'returned');
create type public.order_payment_state as enum (
  'unpaid', 'pending', 'partial', 'paid', 'refunding', 'partially_refunded', 'refunded', 'failed');

alter table public.orders
  add column commercial_status public.order_commercial_status not null default 'request',
  add column fulfillment_status public.order_fulfillment_status not null default 'unprepared',
  add column payment_state public.order_payment_state not null default 'unpaid',
  add column version integer not null default 1 check (version >= 1),
  -- Idempotence de création : clé liée à la session + empreinte du contenu.
  add column idempotency_key text unique check (idempotency_key is null or char_length(idempotency_key) between 16 and 200),
  add column payload_hash text check (payload_hash is null or payload_hash ~ '^[0-9a-f]{64}$'),
  add column source text not null default 'storefront'
    check (source in ('storefront', 'whatsapp_assisted', 'quick_sale', 'assistant')),
  add column payment_method public.payment_method,
  -- Frais inconnus : jamais zéro implicite (« à confirmer »).
  add column delivery_fee_status text not null default 'to_confirm'
    check (delivery_fee_status in ('known', 'free', 'to_confirm', 'not_applicable')),
  add column confirmed_at timestamptz,
  add column shipped_at timestamptz,
  add column delivered_at timestamptz,
  add column closed_at timestamptz,
  add column assigned_to uuid references auth.users (id) on delete set null,
  add column internal_note text check (char_length(internal_note) <= 2000);
create index orders_axes_idx on public.orders (commercial_status, fulfillment_status, placed_at desc);
create index orders_assigned_idx on public.orders (assigned_to) where assigned_to is not null;

-- Le stock d'un produit observé est une donnée de démonstration tant que CIS-TECH
-- ne l'a pas communiqué : marquage explicite, purgeable.
alter table public.inventory_levels add column is_demo boolean not null default false;

-- Lignes : options figées.
alter table public.order_items add column variant_options jsonb not null default '{}'::jsonb
  check (jsonb_typeof(variant_options) = 'object');

-- Coût unitaire figé : table séparée, jamais lisible par le client (margins.view).
create table public.order_item_costs (
  order_item_id uuid primary key references public.order_items (id) on delete cascade,
  unit_cost_xof public.amount_xof,
  cost_source text not null check (cost_source in ('variant_cost', 'unknown')),
  recorded_at timestamptz not null default now()
);
alter table public.order_item_costs enable row level security;
create policy order_item_costs_read on public.order_item_costs for select to authenticated
  using ((select private.has_permission('margins.view')));

-- Historique append-only des trois axes.
create table public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  axis text not null check (axis in ('commercial', 'fulfillment', 'payment', 'note', 'creation')),
  from_value text,
  to_value text not null,
  reason text check (char_length(reason) <= 500),
  actor_id uuid,
  order_version integer not null,
  created_at timestamptz not null default now()
);
create index order_events_order_idx on public.order_events (order_id, id);
alter table public.order_events enable row level security;
create policy order_events_read on public.order_events for select to authenticated
  using (private.owns_order(order_id) or (select private.has_permission('orders.read')));

create or replace function private.order_events_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and current_setting('cis.demo_purge', true) = 'on' then
    return old;
  end if;
  raise exception 'l''historique des commandes est en ajout seul' using errcode = '42501';
end;
$$;
create trigger order_events_append_only before update or delete on public.order_events
  for each row execute function private.order_events_append_only();

-- Statut historique (0006) dérivé des trois axes.
create or replace function private.derive_legacy_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Les axes ne changent que par public.order_transition (effets de stock, historique,
  -- permissions) ; le statut historique est dérivé et ne s'écrit jamais directement.
  if tg_op = 'UPDATE' and current_setting('cis.order_transition', true) is distinct from 'on' then
    if (new.commercial_status, new.fulfillment_status, new.payment_state, new.version)
       is distinct from (old.commercial_status, old.fulfillment_status, old.payment_state, old.version) then
      raise exception 'les états de commande changent uniquement par order_transition' using errcode = '42501';
    end if;
    if new.status is distinct from old.status then
      raise exception 'statut dérivé des trois axes : utiliser order_transition' using errcode = '42501';
    end if;
  end if;
  new.status := case
    when new.commercial_status = 'cancelled' then 'cancelled'
    when new.fulfillment_status in ('returned', 'returning') then 'returned'
    when new.fulfillment_status = 'delivered' then 'delivered'
    when new.fulfillment_status in ('shipped', 'failed') then 'out_for_delivery'
    when new.fulfillment_status in ('preparing', 'ready') then 'preparing'
    when new.commercial_status in ('confirmed', 'closed', 'dispute') then 'confirmed'
    else 'pending'
  end::public.order_status;
  if new.status = 'cancelled' and new.cancelled_at is null then
    new.cancelled_at := now();
  end if;
  return new;
end;
$$;
create trigger orders_derive_status before insert or update on public.orders
  for each row execute function private.derive_legacy_status();

-- ---------------------------------------------------------------------
-- Création de commande. Appel serveur uniquement (service_role).
-- p_payload : {
--   "lines": [{"variant_id": uuid, "quantity": int}],
--   "contact": {"name", "phone" (E.164), "email"?},
--   "delivery": {"zone_id"?, "district"?, "landmark"?, "instructions"?, "secondary_phone"?, "gps"?},
--   "channel": "web"|"whatsapp"|…, "source": "storefront"|…, "payment_method": …,
--   "note"?, "expected_subtotal_xof"?
-- }
-- Prix, noms et totaux sont relus en base : le navigateur n'en fournit aucun.
-- ---------------------------------------------------------------------
create or replace function private.place_order(
  p_payload jsonb,
  p_idempotency_key text,
  p_payload_hash text,
  p_is_demo boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.orders;
  v_customer_id uuid;
  v_order public.orders;
  v_line jsonb;
  v_variant record;
  v_subtotal bigint := 0;
  v_zone public.delivery_zones;
  v_fee bigint := 0;
  v_fee_status text := 'to_confirm';
  v_item_id uuid;
  v_lines integer := 0;
  v_seen uuid[] := '{}';
begin
  if (select auth.role()) is distinct from 'service_role' and current_user <> 'postgres' then
    raise exception 'réservé au serveur' using errcode = '42501';
  end if;
  if p_idempotency_key is null or p_payload_hash is null then
    raise exception 'clé d''idempotence obligatoire' using errcode = '22023';
  end if;

  -- Envois simultanés de la même clé : sérialisés, le second retrouve la commande du premier.
  perform pg_advisory_xact_lock(hashtextextended('place_order:' || p_idempotency_key, 0));
  -- Rejeu : même clé + même contenu → même commande ; contenu modifié → nouvelle confirmation.
  select * into v_existing from public.orders where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.payload_hash = p_payload_hash then
      return jsonb_build_object('order_id', v_existing.id, 'order_number', v_existing.order_number,
                                'replayed', true, 'total_xof', v_existing.total_xof);
    end if;
    raise exception 'contenu modifié : nouvelle confirmation requise' using errcode = 'P0001', hint = 'payload_changed';
  end if;

  if jsonb_typeof(p_payload -> 'lines') <> 'array' or jsonb_array_length(p_payload -> 'lines') = 0 then
    raise exception 'panier vide' using errcode = '22023';
  end if;
  if jsonb_array_length(p_payload -> 'lines') > 50 then
    raise exception 'trop de lignes' using errcode = '22023';
  end if;

  -- Contrôle de toutes les lignes avant toute écriture.
  for v_line in select * from jsonb_array_elements(p_payload -> 'lines') loop
    if (v_line ->> 'quantity')::integer not between 1 and 20 then
      raise exception 'quantité invalide' using errcode = '22023';
    end if;
    if (v_line ->> 'variant_id')::uuid = any (v_seen) then
      raise exception 'ligne en double' using errcode = '22023';
    end if;
    v_seen := v_seen || (v_line ->> 'variant_id')::uuid;
    select v.id, v.price_xof into v_variant
      from public.product_variants v join public.products p on p.id = v.product_id
     where v.id = (v_line ->> 'variant_id')::uuid and v.status = 'active' and p.status = 'active';
    if not found then
      raise exception 'article indisponible' using errcode = 'P0001', hint = 'variant_unavailable';
    end if;
    v_subtotal := v_subtotal + v_variant.price_xof * (v_line ->> 'quantity')::integer;
  end loop;

  if p_payload ? 'expected_subtotal_xof'
     and (p_payload ->> 'expected_subtotal_xof')::bigint is distinct from v_subtotal then
    raise exception 'prix modifiés : nouvelle confirmation requise' using errcode = 'P0001', hint = 'price_changed';
  end if;

  if nullif(p_payload #>> '{delivery,zone_id}', '') is not null then
    select * into v_zone from public.delivery_zones
     where id = (p_payload #>> '{delivery,zone_id}')::uuid and is_active;
    if not found then
      raise exception 'zone de livraison inconnue' using errcode = 'P0001', hint = 'zone_unavailable';
    end if;
    if v_zone.fee_xof is not null then
      v_fee := v_zone.fee_xof;
      v_fee_status := case when v_zone.fee_xof = 0 then 'free' else 'known' end;
    end if;
  end if;

  insert into public.customers (full_name, phone, email, is_demo)
  values (p_payload #>> '{contact,name}', p_payload #>> '{contact,phone}',
          nullif(p_payload #>> '{contact,email}', ''), p_is_demo)
  returning id into v_customer_id;

  insert into public.orders (
    customer_id, channel, source, payment_method, contact_name, contact_phone, contact_email,
    delivery_zone_id, delivery_zone_name, delivery_address, subtotal_xof, discount_xof,
    delivery_fee_xof, delivery_fee_status, total_xof, customer_note, is_demo,
    idempotency_key, payload_hash)
  values (
    v_customer_id,
    coalesce(p_payload ->> 'channel', 'web')::public.order_channel,
    coalesce(p_payload ->> 'source', 'storefront'),
    nullif(p_payload ->> 'payment_method', '')::public.payment_method,
    p_payload #>> '{contact,name}', p_payload #>> '{contact,phone}', nullif(p_payload #>> '{contact,email}', ''),
    v_zone.id, v_zone.name,
    jsonb_strip_nulls(jsonb_build_object(
      'district', p_payload #>> '{delivery,district}',
      'landmark', p_payload #>> '{delivery,landmark}',
      'instructions', p_payload #>> '{delivery,instructions}',
      'secondary_phone', p_payload #>> '{delivery,secondary_phone}',
      'gps', p_payload #> '{delivery,gps}')),
    v_subtotal, 0, v_fee, v_fee_status, v_subtotal + v_fee,
    nullif(p_payload ->> 'note', ''), p_is_demo, p_idempotency_key, p_payload_hash)
  returning * into v_order;

  for v_line in select * from jsonb_array_elements(p_payload -> 'lines') loop
    insert into public.order_items (order_id, variant_id, product_name, variant_name, sku,
                                    unit_price_xof, quantity, warranty_months, variant_options)
    select v_order.id, v.id, p.name, v.name, v.sku, v.price_xof, (v_line ->> 'quantity')::integer,
           p.warranty_months, v.options
      from public.product_variants v join public.products p on p.id = v.product_id
     where v.id = (v_line ->> 'variant_id')::uuid
    returning id into v_item_id;
    insert into public.order_item_costs (order_item_id, unit_cost_xof, cost_source)
    select v_item_id, vc.cost_price_xof, case when vc.cost_price_xof is null then 'unknown' else 'variant_cost' end
      from (select (v_line ->> 'variant_id')::uuid as id) x
      left join public.variant_costs vc on vc.variant_id = x.id;
    v_lines := v_lines + 1;
  end loop;

  insert into public.order_events (order_id, axis, to_value, reason, order_version)
  values (v_order.id, 'creation', 'request', coalesce(p_payload ->> 'source', 'storefront'), v_order.version);

  return jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number,
                            'replayed', false, 'subtotal_xof', v_subtotal, 'delivery_fee_xof', v_fee,
                            'delivery_fee_status', v_fee_status, 'total_xof', v_order.total_xof,
                            'lines', v_lines);
end;
$$;
revoke all on function private.place_order(jsonb, text, text, boolean) from public;
grant execute on function private.place_order(jsonb, text, text, boolean) to service_role;

-- ---------------------------------------------------------------------
-- Transitions. Table des transitions autorisées : toute autre est refusée.
-- Version attendue (concurrence optimiste) et motif obligatoires pour les
-- annulations, échecs et litiges.
-- ---------------------------------------------------------------------
create table public.order_transition_rules (
  axis text not null check (axis in ('commercial', 'fulfillment', 'payment')),
  from_value text not null,
  to_value text not null,
  requires_reason boolean not null default false,
  primary key (axis, from_value, to_value)
);
alter table public.order_transition_rules enable row level security;
create policy order_transition_rules_read on public.order_transition_rules for select to authenticated
  using ((select private.has_permission('orders.read')));

insert into public.order_transition_rules (axis, from_value, to_value, requires_reason) values
  ('commercial', 'request', 'confirmed', false),
  ('commercial', 'request', 'cancelled', true),
  ('commercial', 'confirmed', 'cancelled', true),
  ('commercial', 'confirmed', 'closed', false),
  ('commercial', 'confirmed', 'dispute', true),
  ('commercial', 'closed', 'dispute', true),
  ('commercial', 'dispute', 'confirmed', true),
  ('commercial', 'dispute', 'closed', true),
  ('fulfillment', 'unprepared', 'preparing', false),
  ('fulfillment', 'preparing', 'ready', false),
  ('fulfillment', 'preparing', 'unprepared', true),
  ('fulfillment', 'ready', 'shipped', false),
  ('fulfillment', 'ready', 'preparing', true),
  ('fulfillment', 'shipped', 'delivered', false),
  ('fulfillment', 'shipped', 'failed', true),
  ('fulfillment', 'failed', 'shipped', false),
  ('fulfillment', 'failed', 'returned', true),
  ('fulfillment', 'delivered', 'returning', true),
  ('fulfillment', 'returning', 'returned', false),
  ('payment', 'unpaid', 'pending', false),
  ('payment', 'unpaid', 'paid', false),
  ('payment', 'pending', 'paid', false),
  ('payment', 'pending', 'partial', false),
  ('payment', 'pending', 'failed', true),
  ('payment', 'unpaid', 'partial', false),
  ('payment', 'partial', 'paid', false),
  ('payment', 'failed', 'pending', false),
  ('payment', 'paid', 'refunding', true),
  ('payment', 'partial', 'refunding', true),
  ('payment', 'refunding', 'partially_refunded', false),
  ('payment', 'refunding', 'refunded', false);

create or replace function public.order_transition(
  p_order_id uuid,
  p_axis text,
  p_to text,
  p_expected_version integer,
  p_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_from text;
  v_rule public.order_transition_rules;
  v_item record;
  v_ok boolean;
  v_actor uuid := (select auth.uid());
  v_key text;
begin
  if (select auth.role()) is distinct from 'service_role'
     and not private.has_permission('orders.manage') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  if p_axis = 'payment' and p_to in ('refunding', 'refunded', 'partially_refunded')
     and (select auth.role()) is distinct from 'service_role'
     and not private.has_permission('payments.refund') then
    raise exception 'permission refusée (remboursement)' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'commande introuvable' using errcode = 'P0002';
  end if;
  if v_order.version <> p_expected_version then
    raise exception 'commande modifiée entre-temps' using errcode = 'P0001', hint = 'version_conflict';
  end if;

  v_from := case p_axis
    when 'commercial' then v_order.commercial_status::text
    when 'fulfillment' then v_order.fulfillment_status::text
    when 'payment' then v_order.payment_state::text end;
  select * into v_rule from public.order_transition_rules
   where axis = p_axis and from_value = v_from and to_value = p_to;
  if not found then
    raise exception 'transition interdite : % → %', v_from, p_to using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  if v_rule.requires_reason and coalesce(trim(p_reason), '') = '' then
    raise exception 'motif obligatoire' using errcode = '22023', hint = 'reason_required';
  end if;

  -- Cohérence entre axes.
  -- Un retour reste possible après clôture (SAV, garantie).
  if p_axis = 'fulfillment' and v_order.commercial_status not in ('confirmed', 'dispute')
     and not (v_order.commercial_status = 'closed' and p_to in ('returning', 'returned')) then
    raise exception 'la commande doit être confirmée avant la préparation' using errcode = 'P0001', hint = 'not_confirmed';
  end if;
  if p_axis = 'commercial' and p_to = 'cancelled'
     and v_order.fulfillment_status not in ('unprepared', 'preparing', 'ready') then
    raise exception 'commande expédiée : passer par la procédure de retour' using errcode = 'P0001', hint = 'already_shipped';
  end if;
  if p_axis = 'commercial' and p_to = 'closed'
     and not (v_order.fulfillment_status in ('delivered', 'returned')
              and v_order.payment_state in ('paid', 'refunded', 'partially_refunded', 'unpaid')
              and (v_order.payment_state <> 'unpaid' or v_order.fulfillment_status = 'returned')) then
    raise exception 'clôture impossible : livraison et paiement non résolus' using errcode = 'P0001', hint = 'not_closable';
  end if;

  -- Effets de stock (une clé d'idempotence par commande, ligne et étape).
  for v_item in select oi.id, oi.variant_id, oi.quantity from public.order_items oi
                 where oi.order_id = p_order_id and oi.variant_id is not null loop
    v_key := p_order_id || ':' || v_item.id || ':';
    if p_axis = 'commercial' and p_to = 'confirmed' and v_from = 'request' then
      v_ok := private.stock_apply(v_item.variant_id, 'reservation', 0, v_item.quantity, 0, 0,
                                  v_key || 'reserve', p_order_id, null, v_actor);
      if not v_ok then
        raise exception 'stock insuffisant pour confirmer' using errcode = 'P0001', hint = 'insufficient_stock';
      end if;
    elsif p_axis = 'commercial' and p_to = 'cancelled' and v_from = 'confirmed' then
      perform private.stock_apply(v_item.variant_id, 'release', 0, -v_item.quantity, 0, 0,
                                  v_key || 'release', p_order_id, p_reason, v_actor);
    elsif p_axis = 'fulfillment' and p_to = 'shipped' and v_from = 'ready' then
      perform private.stock_apply(v_item.variant_id, 'shipment', -v_item.quantity, -v_item.quantity,
                                  v_item.quantity, 0, v_key || 'ship', p_order_id, null, v_actor);
    elsif p_axis = 'fulfillment' and p_to = 'delivered' then
      perform private.stock_apply(v_item.variant_id, 'delivery', 0, 0, -v_item.quantity, 0,
                                  v_key || 'deliver', p_order_id, null, v_actor);
    elsif p_axis = 'fulfillment' and p_to = 'returned' and v_from = 'failed' then
      perform private.stock_apply(v_item.variant_id, 'delivery_failed', 0, 0, -v_item.quantity,
                                  v_item.quantity, v_key || 'return-failed', p_order_id, p_reason, v_actor);
    elsif p_axis = 'fulfillment' and p_to = 'returned' and v_from = 'returning' then
      perform private.stock_apply(v_item.variant_id, 'customer_return', 0, 0, 0, v_item.quantity,
                                  v_key || 'return', p_order_id, p_reason, v_actor);
    end if;
  end loop;

  perform set_config('cis.order_transition', 'on', true);
  update public.orders set
    -- Colonne citée pour déclencher l'historique 0006 (dérivée par le trigger BEFORE).
    status = status,
    commercial_status = case when p_axis = 'commercial' then p_to::public.order_commercial_status else commercial_status end,
    fulfillment_status = case when p_axis = 'fulfillment' then p_to::public.order_fulfillment_status else fulfillment_status end,
    payment_state = case when p_axis = 'payment' then p_to::public.order_payment_state else payment_state end,
    confirmed_at = case when p_axis = 'commercial' and p_to = 'confirmed' then coalesce(confirmed_at, now()) else confirmed_at end,
    shipped_at = case when p_axis = 'fulfillment' and p_to = 'shipped' then now() else shipped_at end,
    delivered_at = case when p_axis = 'fulfillment' and p_to = 'delivered' then now() else delivered_at end,
    closed_at = case when p_axis = 'commercial' and p_to = 'closed' then now() else closed_at end,
    cancelled_at = case when p_axis = 'commercial' and p_to = 'cancelled' then now() else cancelled_at end,
    version = version + 1
  where id = p_order_id
  returning * into v_order;
  perform set_config('cis.order_transition', 'off', true);

  insert into public.order_events (order_id, axis, from_value, to_value, reason, actor_id, order_version)
  values (p_order_id, p_axis, v_from, p_to, nullif(trim(p_reason), ''), v_actor, v_order.version);

  return jsonb_build_object('order_id', v_order.id, 'version', v_order.version,
                            'commercial', v_order.commercial_status, 'fulfillment', v_order.fulfillment_status,
                            'payment', v_order.payment_state);
end;
$$;
revoke all on function public.order_transition(uuid, text, text, integer, text) from public, anon;
grant execute on function public.order_transition(uuid, text, text, integer, text) to authenticated, service_role;

-- Contrôle d'un retour en quarantaine : conforme → stock vendable ; sinon sortie définitive.
create or replace function public.inspect_quarantine(
  p_variant_id uuid,
  p_quantity integer,
  p_conforming boolean,
  p_note text,
  p_idempotency_key text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.role()) is distinct from 'service_role'
     and not private.has_permission('inventory.adjust') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity <= 0 or coalesce(trim(p_note), '') = '' then
    raise exception 'quantité et motif obligatoires' using errcode = '22023';
  end if;
  if p_conforming then
    return private.stock_apply(p_variant_id, 'return_inspected', p_quantity, 0, 0, -p_quantity,
                               p_idempotency_key, null, p_note);
  end if;
  return private.stock_apply(p_variant_id, 'damage', 0, 0, 0, -p_quantity, p_idempotency_key, null, p_note);
end;
$$;
revoke all on function public.inspect_quarantine(uuid, integer, boolean, text, text) from public, anon;
grant execute on function public.inspect_quarantine(uuid, integer, boolean, text, text) to authenticated, service_role;

-- Vente physique immédiate (vente rapide) : sortie de on_hand une seule fois.
create or replace function private.physical_sale_stock(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item record;
begin
  for v_item in select oi.id, oi.variant_id, oi.quantity from public.order_items oi
                 where oi.order_id = p_order_id and oi.variant_id is not null loop
    if not private.stock_apply(v_item.variant_id, 'physical_sale', -v_item.quantity, 0, 0, 0,
                               p_order_id || ':' || v_item.id || ':physical', p_order_id) then
      raise exception 'stock insuffisant' using errcode = 'P0001', hint = 'insufficient_stock';
    end if;
  end loop;
  return true;
end;
$$;
revoke all on function private.physical_sale_stock(uuid) from public;
grant execute on function private.physical_sale_stock(uuid) to service_role;

-- Permission dédiée aux remboursements (validation humaine, CO-04).
insert into public.permissions (code, description) values
  ('payments.refund', 'Valider un remboursement ou un avoir')
on conflict (code) do nothing;
insert into public.role_permissions (role_code, permission_code) values ('owner', 'payments.refund')
on conflict do nothing;

-- Coûts de démonstration (coûts réels inconnus) : marqués et purgeables.
alter table public.variant_costs add column is_demo boolean not null default false;

-- Purge des données de démonstration étendue au modèle 0013 :
-- commandes fictives, stocks et coûts fictifs posés sur des produits observés.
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

  delete from public.product_variants where product_id in (select id from public.products where is_demo);
  delete from public.products where is_demo;
  get diagnostics v_products = row_count;
  delete from public.delivery_zones where is_demo;
  get diagnostics v_zones = row_count;

  return jsonb_build_object('orders', v_orders, 'customers', v_customers, 'stock_levels', v_stock,
                            'products', v_products, 'delivery_zones', v_zones);
end;
$$;
revoke all on function private.purge_demo_data() from public;
grant execute on function private.purge_demo_data() to service_role;
