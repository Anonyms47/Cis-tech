-- =====================================================================
-- CIS-TECH · 0012 · Modèle de stock unique (spécification 05, CO-03 ; D-029)
--
-- Modèle DISJOINT, une ligne par variante (lieu unique, hypothèse documentée) :
--   on_hand     : unités physiquement en magasin et vendables (réservées incluses)
--   reserved    : sous-ensemble de on_hand engagé par des commandes confirmées
--   in_transit  : unités sorties du magasin pour livraison (hors on_hand)
--   quarantine  : unités retournées / endommagées en attente de contrôle (hors on_hand)
--   available   = on_hand − reserved (colonne générée existante)
--
-- Transitions (une seule fonction, journalisée, idempotente) :
--   confirmation        : reserved +q                         (available −q)
--   annulation avant exp.: reserved −q                         (available +q)
--   expédition          : on_hand −q, reserved −q, in_transit +q (available inchangé)
--   livraison           : in_transit −q                       (jamais de seconde sortie)
--   échec de livraison  : reste en transit jusqu'au retour physique
--   retour physique     : in_transit −q, quarantine +q
--   contrôle conforme   : quarantine −q, on_hand +q
--   contrôle non conforme: quarantine −q (sortie définitive, motif obligatoire)
--   vente physique      : on_hand −q (une seule fois)
-- =====================================================================

alter table public.inventory_levels
  add column in_transit integer not null default 0 check (in_transit >= 0),
  add column quarantine integer not null default 0 check (quarantine >= 0);

-- Journal : une ligne par opération, deltas par compartiment, clé d'idempotence.
alter table public.stock_movements
  add column reserved_delta integer not null default 0,
  add column in_transit_delta integer not null default 0,
  add column quarantine_delta integer not null default 0,
  add column idempotency_key text unique check (idempotency_key is null or char_length(idempotency_key) between 8 and 200);
alter table public.stock_movements drop constraint stock_movements_quantity_delta_check;
alter table public.stock_movements add constraint stock_movements_some_delta check (
  quantity_delta <> 0 or reserved_delta <> 0 or in_transit_delta <> 0 or quarantine_delta <> 0
);
comment on column public.stock_movements.quantity_delta is 'Variation de on_hand (stock physique vendable).';

-- Le journal est append-only, y compris pour le rôle serveur.
create or replace function private.stock_movements_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Seule exception : la purge des données de démonstration (private.purge_demo_data),
  -- qui active ce drapeau local à sa transaction.
  if tg_op = 'DELETE' and current_setting('cis.demo_purge', true) = 'on' then
    return old;
  end if;
  raise exception 'le journal des mouvements de stock est en ajout seul' using errcode = '42501';
end;
$$;
create trigger stock_movements_append_only before update or delete on public.stock_movements
  for each row execute function private.stock_movements_append_only();

-- ---------------------------------------------------------------------
-- Fonction unique de mouvement. Verrou de ligne (SELECT … FOR UPDATE), contrôles
-- d'invariants par les CHECK, idempotence par clé : un rejeu renvoie le résultat
-- d'origine sans second effet. Retour : true si appliqué (ou déjà appliqué),
-- false si le disponible est insuffisant pour une réservation / vente.
-- ---------------------------------------------------------------------
create or replace function private.stock_apply(
  p_variant_id uuid,
  p_reason public.stock_movement_reason,
  p_on_hand integer,
  p_reserved integer,
  p_in_transit integer,
  p_quarantine integer,
  p_idempotency_key text,
  p_order_id uuid default null,
  p_note text default null,
  p_actor uuid default null
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_level public.inventory_levels;
begin
  if p_idempotency_key is null then
    raise exception 'clé d''idempotence obligatoire' using errcode = '22023';
  end if;
  if coalesce(p_on_hand, 0) = 0 and coalesce(p_reserved, 0) = 0
     and coalesce(p_in_transit, 0) = 0 and coalesce(p_quarantine, 0) = 0 then
    raise exception 'mouvement nul interdit' using errcode = '22023';
  end if;
  if exists (select 1 from public.stock_movements where idempotency_key = p_idempotency_key) then
    return true;
  end if;

  insert into public.inventory_levels (variant_id) values (p_variant_id) on conflict (variant_id) do nothing;
  select * into v_level from public.inventory_levels where variant_id = p_variant_id for update;

  -- Une réservation ou une vente directe ne doit jamais dépasser le disponible.
  if (coalesce(p_reserved, 0) > 0 and coalesce(p_on_hand, 0) = 0)
     and v_level.on_hand - v_level.reserved < p_reserved then
    return false;
  end if;
  if p_reason = 'physical_sale' and v_level.on_hand - v_level.reserved < -p_on_hand then
    return false;
  end if;

  update public.inventory_levels
     set on_hand = on_hand + coalesce(p_on_hand, 0),
         reserved = reserved + coalesce(p_reserved, 0),
         in_transit = in_transit + coalesce(p_in_transit, 0),
         quarantine = quarantine + coalesce(p_quarantine, 0)
   where variant_id = p_variant_id
  returning * into v_level;

  insert into public.stock_movements (
    variant_id, quantity_delta, reserved_delta, in_transit_delta, quarantine_delta,
    resulting_on_hand, reason, order_id, note, actor_id, idempotency_key)
  values (p_variant_id, coalesce(p_on_hand, 0), coalesce(p_reserved, 0), coalesce(p_in_transit, 0),
          coalesce(p_quarantine, 0), v_level.on_hand, p_reason, p_order_id, p_note,
          coalesce(p_actor, (select auth.uid())), p_idempotency_key);
  return true;
end;
$$;
revoke all on function private.stock_apply(uuid, public.stock_movement_reason, integer, integer, integer, integer, text, uuid, text, uuid) from public;
grant execute on function private.stock_apply(uuid, public.stock_movement_reason, integer, integer, integer, integer, text, uuid, text, uuid) to service_role;

-- Les fonctions de la migration 0004 passent désormais par le journal unique.
create or replace function private.reserve_stock(p_variant_id uuid, p_quantity integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'quantité invalide' using errcode = '22023';
  end if;
  return private.stock_apply(p_variant_id, 'reservation', 0, p_quantity, 0, 0,
                             'legacy-reserve:' || gen_random_uuid());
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
  perform private.stock_apply(p_variant_id, 'release', 0, -p_quantity, 0, 0,
                              'legacy-release:' || gen_random_uuid());
end;
$$;

-- Ajustement manuel par l'équipe : motif obligatoire, journalisé (inventory.adjust).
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
begin
  if (select auth.role()) is distinct from 'service_role'
     and not private.has_permission('inventory.adjust') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  if p_reason in ('adjustment', 'damage', 'correction') and coalesce(trim(p_note), '') = '' then
    raise exception 'motif obligatoire pour une correction de stock' using errcode = '22023';
  end if;
  if p_reason in ('reservation', 'release', 'shipment', 'delivery', 'delivery_failed',
                  'return_inspected', 'quarantine', 'physical_sale', 'sale') then
    raise exception 'ce mouvement est réservé au moteur de commande' using errcode = '22023';
  end if;
  perform private.stock_apply(p_variant_id, p_reason, p_delta, 0, 0, 0,
                              'manual:' || gen_random_uuid(), p_order_id, p_note);
  return (select on_hand from public.inventory_levels where variant_id = p_variant_id);
end;
$$;

-- La purge de démonstration (0008) doit pouvoir effacer le journal des produits fictifs.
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
  perform set_config('cis.demo_purge', 'on', true);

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
