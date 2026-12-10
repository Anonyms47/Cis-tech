-- =====================================================================
-- Vente rapide (AD-03) : saisie par l'équipe d'une vente WhatsApp, téléphone,
-- réseaux sociaux ou comptoir. MÊME moteur que la boutique (pas de table de
-- ventes parallèle) : private.place_order relit prix et noms en base, puis
-- public.order_transition confirme (réservation du stock) et, pour une remise
-- au comptoir, enchaîne remise et encaissement — chaque étape est journalisée
-- au nom de l'agent.
-- Pas de remise commerciale : aucune règle n'est définie (BUSINESS_RULES.md).
-- =====================================================================

-- Garde-fou en base, en plus du drapeau serveur ENABLE_REAL_ORDERS : tant que ce
-- paramètre n'est pas explicitement activé, toute vente rapide est marquée fictive.
insert into public.settings (key, value, is_public, description)
values ('orders.real_orders_enabled', 'false'::jsonb, false,
        'Ventes rapides réelles autorisées. Tant que false, elles sont marquées [DÉMO] (is_demo).')
on conflict (key) do nothing;

create or replace function public.quick_sale(
  p_payload jsonb,
  p_idempotency_key text,
  p_handover text,
  p_paid boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_demo boolean;
  v_placed jsonb;
  v_state jsonb;
  v_order_id uuid;
  v_version integer;
  v_step record;
  v_payload jsonb;
  v_reason constant text := 'Vente rapide : remise au comptoir';
begin
  if not private.has_permission('orders.manage') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  if p_handover not in ('immediate', 'delivery') then
    raise exception 'mode de remise invalide' using errcode = '22023';
  end if;
  if p_payload ->> 'channel' is null
     or (p_payload ->> 'channel') not in (select unnest(enum_range(null::public.order_channel))::text) then
    raise exception 'canal invalide' using errcode = '22023';
  end if;
  if p_payload ->> 'payment_method' is null
     or (p_payload ->> 'payment_method') not in (select unnest(enum_range(null::public.payment_method))::text) then
    raise exception 'mode de paiement invalide' using errcode = '22023';
  end if;
  -- Remise immédiate : la vente est payée sur place ; le paiement à la livraison n'a pas de sens.
  if p_handover = 'immediate' and (not p_paid or p_payload ->> 'payment_method' = 'cash_on_delivery') then
    raise exception 'remise immédiate : paiement reçu obligatoire' using errcode = 'P0001', hint = 'payment_required';
  end if;
  if p_handover = 'delivery' and p_paid and p_payload ->> 'payment_method' = 'cash_on_delivery' then
    raise exception 'paiement à la livraison : rien n''est encore encaissé' using errcode = 'P0001', hint = 'payment_required';
  end if;

  select not coalesce((select value = 'true'::jsonb from public.settings
                        where key = 'orders.real_orders_enabled'), false)
    into v_is_demo;

  -- Le serveur fixe source et clé ; le contenu est empreinte en base (jsonb normalisé).
  v_payload := (p_payload - 'source') || jsonb_build_object('source', 'quick_sale',
                 'handover', p_handover, 'paid', p_paid);
  v_placed := private.place_order(
    v_payload - 'handover' - 'paid',
    'quick:' || p_idempotency_key,
    encode(sha256(convert_to(v_payload::text, 'UTF8')), 'hex'),
    v_is_demo);
  v_order_id := (v_placed ->> 'order_id')::uuid;

  if (v_placed ->> 'replayed')::boolean then
    return v_placed || jsonb_build_object('is_demo', v_is_demo);
  end if;

  -- Remise au comptoir : aucune livraison, donc aucun frais « à confirmer » (colonne non figée).
  if p_handover = 'immediate' then
    update public.orders set delivery_fee_status = 'not_applicable' where id = v_order_id;
  end if;

  v_state := public.order_transition(v_order_id, 'commercial', 'confirmed', 1, null);
  v_version := (v_state ->> 'version')::integer;

  if p_paid then
    v_state := public.order_transition(v_order_id, 'payment', 'paid', v_version,
                 case when p_handover = 'immediate' then v_reason else 'Vente rapide : paiement reçu' end);
    v_version := (v_state ->> 'version')::integer;
  end if;

  if p_handover = 'immediate' then
    for v_step in select * from (values (1, 'preparing'), (2, 'ready'), (3, 'shipped'), (4, 'delivered')) s(n, to_value)
                   order by n loop
      v_state := public.order_transition(v_order_id, 'fulfillment', v_step.to_value, v_version, v_reason);
      v_version := (v_state ->> 'version')::integer;
    end loop;
    v_state := public.order_transition(v_order_id, 'commercial', 'closed', v_version, v_reason);
  end if;

  return v_placed || v_state || jsonb_build_object('is_demo', v_is_demo);
end;
$$;
revoke all on function public.quick_sale(jsonb, text, text, boolean) from public, anon;
grant execute on function public.quick_sale(jsonb, text, text, boolean) to authenticated;
