-- =====================================================================
-- Console d'équipe (CIS Control, phase 7)
-- * Recherche d'un compte d'équipe FICTIF pour l'adaptateur de démonstration (D-035).
-- * Contexte de l'agent connecté (rôle, permissions) relu en base à chaque requête.
-- * Ajustement manuel de stock idempotent (double clic / rejeu réseau sans double effet).
-- =====================================================================

-- 1. Adaptateur de démonstration : ne résout QUE les comptes du domaine réservé
--    `demo.cis-tech.invalid` (RFC 2606) et seulement s'ils sont membres actifs.
--    Un compte réel ne peut jamais être ouvert par le mot de passe de démonstration.
create or replace function private.demo_staff_lookup(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id
  from auth.users u
  join public.staff_members sm on sm.user_id = u.id
  where sm.is_active
    and lower(u.email::text) = lower(trim(p_email))
    and lower(u.email::text) like '%@demo.cis-tech.invalid'
  limit 1;
$$;
revoke all on function private.demo_staff_lookup(text) from public;
grant execute on function private.demo_staff_lookup(text) to service_role;

-- 2. Contexte de l'agent connecté : uniquement sa propre fiche, uniquement si active.
create or replace function public.staff_context()
returns table (
  user_id uuid,
  role_code text,
  role_label text,
  display_name text,
  permissions text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select sm.user_id,
         sm.role_code,
         r.label,
         p.display_name,
         coalesce(
           (select array_agg(rp.permission_code order by rp.permission_code)
              from public.role_permissions rp where rp.role_code = sm.role_code),
           '{}')
  from public.staff_members sm
  join public.roles r on r.code = sm.role_code
  left join public.profiles p on p.id = sm.user_id
  where sm.user_id = (select auth.uid())
    and sm.is_active;
$$;
revoke all on function public.staff_context() from public, anon;
grant execute on function public.staff_context() to authenticated;

-- 3. Ajustement manuel idempotent. Les mouvements du moteur de commande restent interdits ici.
create or replace function public.adjust_stock(
  p_variant_id uuid,
  p_delta integer,
  p_reason public.stock_movement_reason,
  p_note text,
  p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_level public.inventory_levels;
begin
  if (select auth.role()) is distinct from 'service_role'
     and not private.has_permission('inventory.adjust') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  if p_reason not in ('purchase_receipt', 'adjustment', 'damage', 'correction') then
    raise exception 'motif de mouvement non autorisé' using errcode = '22023', hint = 'invalid_reason';
  end if;
  if p_delta is null or p_delta = 0 or abs(p_delta) > 10000 then
    raise exception 'quantité invalide' using errcode = '22023', hint = 'invalid_quantity';
  end if;
  if p_reason = 'purchase_receipt' and p_delta < 0 then
    raise exception 'une réception est une entrée' using errcode = '22023', hint = 'invalid_direction';
  end if;
  if p_reason = 'damage' and p_delta > 0 then
    raise exception 'une casse est une sortie' using errcode = '22023', hint = 'invalid_direction';
  end if;
  if coalesce(trim(p_note), '') = '' or char_length(p_note) > 500 then
    raise exception 'motif obligatoire (500 caractères max.)' using errcode = '22023', hint = 'note_required';
  end if;
  if p_idempotency_key is null or char_length(p_idempotency_key) not between 16 and 200 then
    raise exception 'clé d''idempotence invalide' using errcode = '22023';
  end if;
  if not exists (select 1 from public.product_variants where id = p_variant_id) then
    raise exception 'variante introuvable' using errcode = 'P0002';
  end if;

  select * into v_level from public.inventory_levels where variant_id = p_variant_id for update;
  -- Une sortie ne peut pas entamer le stock déjà réservé par des commandes confirmées.
  if p_delta < 0
     and not exists (select 1 from public.stock_movements
                      where idempotency_key = 'manual:' || p_idempotency_key)
     and coalesce(v_level.on_hand, 0) - coalesce(v_level.reserved, 0) < -p_delta then
    raise exception 'sortie supérieure au disponible' using errcode = 'P0001', hint = 'insufficient_stock';
  end if;

  perform private.stock_apply(p_variant_id, p_reason, p_delta, 0, 0, 0,
                              'manual:' || p_idempotency_key, null, trim(p_note));
  select * into v_level from public.inventory_levels where variant_id = p_variant_id;
  return jsonb_build_object(
    'on_hand', v_level.on_hand,
    'reserved', v_level.reserved,
    'available', v_level.available,
    'quarantine', v_level.quarantine);
end;
$$;
revoke all on function public.adjust_stock(uuid, integer, public.stock_movement_reason, text, text) from public, anon;
grant execute on function public.adjust_stock(uuid, integer, public.stock_movement_reason, text, text) to authenticated, service_role;

-- 4. Écritures directes sur les commandes : les axes et montants étaient déjà protégés par
--    déclencheurs ; le numéro, les coordonnées, l'adresse figée et les dates ne l'étaient pas.
--    L'équipe ne modifie plus directement que l'affectation. La colonne `internal_note`
--    n'est plus écrite : un client peut lire les colonnes de SA commande, les notes internes
--    vivent donc dans le journal d'événements (axe `note`), dont la lecture les lui masque.
revoke update on public.orders from anon, authenticated;
grant update (assigned_to) on public.orders to authenticated;

create or replace function private.check_order_assignee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assigned_to is not null and new.assigned_to is distinct from old.assigned_to
     and not exists (select 1 from public.staff_members
                      where user_id = new.assigned_to and is_active) then
    raise exception 'affectation à un membre actif de l''équipe uniquement' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger orders_check_assignee before update of assigned_to on public.orders
  for each row execute function private.check_order_assignee();

-- 5. Notes internes horodatées et attribuées (journal append-only, axe `note`).
--    Jamais visibles du client : la politique de lecture des événements les exclut.
drop policy order_events_read on public.order_events;
create policy order_events_read on public.order_events for select to authenticated
  using ((private.owns_order(order_id) and axis <> 'note')
         or (select private.has_permission('orders.read')));

create or replace function public.order_add_note(p_order_id uuid, p_note text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version integer;
  v_id bigint;
begin
  if (select auth.role()) is distinct from 'service_role'
     and not private.has_permission('orders.manage') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  if coalesce(trim(p_note), '') = '' or char_length(trim(p_note)) > 500 then
    raise exception 'note vide ou trop longue (500 caractères max.)' using errcode = '22023', hint = 'note_invalid';
  end if;
  select version into v_version from public.orders where id = p_order_id;
  if not found then
    raise exception 'commande introuvable' using errcode = 'P0002';
  end if;
  insert into public.order_events (order_id, axis, to_value, reason, actor_id, order_version)
  values (p_order_id, 'note', 'note', trim(p_note), (select auth.uid()), v_version)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.order_add_note(uuid, text) from public, anon;
grant execute on function public.order_add_note(uuid, text) to authenticated, service_role;
