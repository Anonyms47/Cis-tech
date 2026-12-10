-- Affectation des commandes (AD-03 « affectation », AD-01 « livraisons à affecter »).
--
-- Jusqu'ici l'équipe pouvait écrire directement la colonne `assigned_to` : sans verrou de
-- version, sans trace dans l'historique, et vers n'importe quel membre actif (y compris un
-- profil sans droit sur les commandes). Désormais :
--   * l'affectation passe uniquement par `public.order_assign` (permission `orders.manage`),
--     avec verrou de version (deux onglets ne s'écrasent pas) et un événement `assignment` ;
--   * on ne peut affecter qu'à un membre actif qui a lui-même `orders.manage` ;
--   * une commande annulée ou clôturée n'est plus affectable (hint `not_assignable`) ;
--   * `public.order_assignees()` liste les personnes affectables, sans ouvrir la table de
--     l'équipe (réservée à `users.manage`) ;
--   * l'événement `assignment` n'est jamais montré au client (identité interne).

-- 1. Nouvel axe d'événement.
alter table public.order_events drop constraint order_events_axis_check;
alter table public.order_events add constraint order_events_axis_check
  check (axis in ('commercial', 'fulfillment', 'payment', 'note', 'creation', 'assignment'));

drop policy order_events_read on public.order_events;
create policy order_events_read on public.order_events for select to authenticated
  using ((private.owns_order(order_id) and axis not in ('note', 'assignment'))
         or (select private.has_permission('orders.read')));

-- 2. Plus d'écriture directe : tout passe par la fonction contrôlée.
revoke update (assigned_to) on public.orders from authenticated;

-- 3. Personne affectable : membre actif disposant de `orders.manage`.
create or replace function private.is_order_assignee(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.staff_members sm
    join public.role_permissions rp on rp.role_code = sm.role_code
    where sm.user_id = p_user_id and sm.is_active and rp.permission_code = 'orders.manage'
  );
$$;
revoke all on function private.is_order_assignee(uuid) from public, anon, authenticated;

create or replace function public.order_assignees()
returns table (user_id uuid, display_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.role()) is distinct from 'service_role'
     and not private.has_permission('orders.read') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  return query
    select sm.user_id, coalesce(nullif(trim(p.display_name), ''), 'Membre de l''équipe')
    from public.staff_members sm
    left join public.profiles p on p.id = sm.user_id
    where private.is_order_assignee(sm.user_id)
    order by 2, 1;
end;
$$;
revoke all on function public.order_assignees() from public, anon;
grant execute on function public.order_assignees() to authenticated, service_role;

-- 4. Affectation (ou désaffectation avec p_assignee = null).
create or replace function public.order_assign(
  p_order_id uuid,
  p_assignee uuid,
  p_expected_version integer
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_previous uuid;
  v_actor uuid := (select auth.uid());
begin
  if (select auth.role()) is distinct from 'service_role'
     and not private.has_permission('orders.manage') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'commande introuvable' using errcode = 'P0002';
  end if;
  if v_order.version is distinct from p_expected_version then
    raise exception 'la commande a changé entre-temps' using errcode = 'P0001', hint = 'version_conflict';
  end if;
  if v_order.commercial_status in ('cancelled', 'closed') then
    raise exception 'commande terminée : affectation impossible' using errcode = 'P0001', hint = 'not_assignable';
  end if;
  if p_assignee is not null and not private.is_order_assignee(p_assignee) then
    raise exception 'affectation à un membre actif chargé des commandes uniquement'
      using errcode = '23514', hint = 'invalid_assignee';
  end if;
  if p_assignee is not distinct from v_order.assigned_to then
    -- Rien à changer : pas de nouvelle version ni d'événement (double clic, rejeu).
    return jsonb_build_object('order_id', v_order.id, 'version', v_order.version,
                              'assigned_to', v_order.assigned_to, 'changed', false);
  end if;

  v_previous := v_order.assigned_to;
  -- La version ne change que dans le moteur de commande (déclencheur derive_legacy_status) :
  -- même mécanisme que order_transition, limité à cette mise à jour (axes inchangés).
  perform set_config('cis.order_transition', 'on', true);
  update public.orders
     set assigned_to = p_assignee, version = version + 1
   where id = p_order_id
  returning * into v_order;
  perform set_config('cis.order_transition', 'off', true);

  insert into public.order_events (order_id, axis, from_value, to_value, actor_id, order_version)
  values (p_order_id, 'assignment', coalesce(v_previous::text, 'none'),
          coalesce(p_assignee::text, 'none'), v_actor, v_order.version);

  return jsonb_build_object('order_id', v_order.id, 'version', v_order.version,
                            'assigned_to', v_order.assigned_to, 'changed', true);
end;
$$;
revoke all on function public.order_assign(uuid, uuid, integer) from public, anon;
grant execute on function public.order_assign(uuid, uuid, integer) to authenticated, service_role;
