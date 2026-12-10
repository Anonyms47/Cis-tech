-- =====================================================================
-- Commandes FICTIVES de démonstration pour la console d'équipe (CIS Control).
--
-- * Créées par le VRAI moteur (private.place_order) puis avancées par
--   public.order_transition : prix figés, réservations et sorties de stock réelles
--   sur le stock fictif de 20_demo_operations.sql.
-- * Clients inventés « [DÉMO] », numéros fictifs de la plage +221 77 000 01 xx ;
--   aucune personne réelle, aucun numéro de CIS-TECH.
-- * is_demo = true : purgeables par private.purge_demo_data().
-- * Chronologie : les commandes sont antidatées (quelques minutes à deux jours) pour
--   que la console montre des délais d'attente réalistes ; les événements suivent.
-- =====================================================================
begin;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- La chronologie fictive réécrit l'horodatage des événements de CES commandes : le
-- verrou append-only est suspendu le temps de cette transaction uniquement.
alter table public.order_events disable trigger order_events_append_only;

do $$
declare
  v_zones uuid[];
  v_variants uuid[];
  v_order uuid;
  v_version integer;
  v_spec record;
  v_step text;
  v_axis text;
  v_to text;
  v_reason text;
  i integer := 0;
begin
  if exists (select 1 from public.orders where idempotency_key like 'demo-seed-order-%') then
    return;
  end if;

  select array_agg(id order by position) into v_zones
  from public.delivery_zones where is_demo and is_active;
  -- Articles réellement disponibles (stock fictif ≥ 3), ordre déterministe.
  select array_agg(v.id order by v.sku) into v_variants
  from public.product_variants v
  join public.products p on p.id = v.product_id
  join public.inventory_levels il on il.variant_id = v.id
  where p.status = 'active' and not p.is_demo and v.status = 'active' and il.available >= 3;
  if v_zones is null or coalesce(array_length(v_variants, 1), 0) < 12 then
    raise notice 'commandes de démonstration ignorées : zones ou stock fictifs absents';
    return;
  end if;

  for v_spec in
    select * from (values
      ('[DÉMO] Awa Ndiaye',      'Plateau',              'Près de la place de l''Indépendance', interval '12 minutes', ''),
      ('[DÉMO] Moussa Diop',     'Almadies',             'Immeuble fictif, 2e étage',           interval '2 hours',    ''),
      ('[DÉMO] Fatou Sarr',      'Parcelles Assainies',  'Unité fictive 14',                    interval '27 hours',   ''),
      ('[DÉMO] Ibrahima Fall',   'Mermoz',               'Face à la pharmacie (fictif)',        interval '5 hours',    'commercial:confirmed'),
      ('[DÉMO] Aïssatou Ba',     'Médina',               'Rue fictive 11',                      interval '7 hours',    'commercial:confirmed,fulfillment:preparing'),
      ('[DÉMO] Cheikh Mbaye',    'Ouakam',               'Derrière le marché (fictif)',         interval '9 hours',    'commercial:confirmed,fulfillment:preparing,fulfillment:ready'),
      ('[DÉMO] Mariama Gueye',   'Pikine',               'Près du rond-point (fictif)',         interval '20 hours',   'commercial:confirmed,fulfillment:preparing,fulfillment:ready,fulfillment:shipped'),
      ('[DÉMO] Ousmane Sow',     'Liberté',              'Villa fictive 6',                     interval '30 hours',   'commercial:confirmed,fulfillment:preparing,fulfillment:ready,fulfillment:shipped,fulfillment:delivered'),
      ('[DÉMO] Khady Faye',      'Fann',                 'Résidence fictive',                   interval '44 hours',   'commercial:confirmed,fulfillment:preparing,fulfillment:ready,fulfillment:shipped,fulfillment:delivered,payment:paid,commercial:closed'),
      ('[DÉMO] Pape Seck',       'Rufisque',             'Quartier fictif',                     interval '26 hours',   'commercial:confirmed,fulfillment:preparing,fulfillment:ready,fulfillment:shipped,fulfillment:failed|Client injoignable au moment de la livraison [DÉMO]'),
      ('[DÉMO] Ndeye Diallo',    'Point E',              'Immeuble fictif B',                   interval '34 hours',   'commercial:cancelled|Le client a annulé par téléphone [DÉMO]')
    ) as t(name, district, landmark, age, steps)
    -- Numérotation croissante dans le temps, comme en exploitation réelle.
    order by age desc
  loop
    i := i + 1;
    v_order := (private.place_order(
      jsonb_build_object(
        'lines', case when i % 3 = 0
          then jsonb_build_array(
            jsonb_build_object('variant_id', v_variants[i], 'quantity', 1),
            jsonb_build_object('variant_id', v_variants[i + 12 - (i % 12)], 'quantity', 1))
          else jsonb_build_array(jsonb_build_object('variant_id', v_variants[i], 'quantity', 1 + (i % 2)))
        end,
        'contact', jsonb_build_object('name', v_spec.name, 'phone', '+2217700001' || lpad(i::text, 2, '0')),
        'delivery', jsonb_build_object(
          'zone_id', (select id from public.delivery_zones where is_demo and v_spec.district = any(districts) limit 1),
          'district', v_spec.district,
          'landmark', v_spec.landmark),
        'payment_method', 'cash_on_delivery'),
      'demo-seed-order-' || lpad(i::text, 6, '0'),
      encode(sha256(convert_to('demo-seed-order-' || i, 'UTF8')), 'hex'),
      true) ->> 'order_id')::uuid;

    if v_spec.steps <> '' then
      foreach v_step in array string_to_array(v_spec.steps, ',') loop
        v_axis := split_part(split_part(v_step, '|', 1), ':', 1);
        v_to := split_part(split_part(v_step, '|', 1), ':', 2);
        v_reason := nullif(split_part(v_step, '|', 2), '');
        select version into v_version from public.orders where id = v_order;
        perform public.order_transition(v_order, v_axis, v_to, v_version, v_reason);
      end loop;
    end if;

    -- Chronologie fictive : commande antidatée, événements répartis ensuite.
    update public.orders set placed_at = now() - v_spec.age where id = v_order;
    update public.order_events e
       set created_at = now() - v_spec.age
                        + (r.rank - 1) * least(v_spec.age / (r.total + 1), interval '45 minutes')
      from (select id, row_number() over (order by id) as rank, count(*) over () as total
              from public.order_events where order_id = v_order) r
     where e.id = r.id;
  end loop;
end $$;

alter table public.order_events enable trigger order_events_append_only;
commit;
