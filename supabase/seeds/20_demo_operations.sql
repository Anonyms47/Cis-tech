-- =====================================================================
-- Données d'EXPLOITATION FICTIVES — démonstration uniquement.
--
-- Le catalogue (produits, prix, images) est observé sur le site officiel
-- (10_catalog_observed.sql). Tout ce qui suit est INVENTÉ pour faire fonctionner
-- la démonstration, marqué is_demo = true / « [DÉMO] », et purgeable par
-- private.purge_demo_data() :
--   * quantités en stock (CIS-TECH ne publie aucun stock) ;
--   * coûts d'achat (inconnus) — volontairement absents pour ~1 variante sur 4
--     afin de démontrer la gestion des coûts inconnus (marge « N/A ») ;
--   * zones et tarifs de livraison (la source annonce une livraison rapide,
--     présentée comme gratuite à Dakar, sans zones ni délais : à confirmer).
-- =====================================================================

-- Stock fictif déterministe (0 à 12 unités ; ~1 variante sur 7 en rupture).
insert into public.inventory_levels (variant_id, on_hand, is_demo)
select v.id,
       case when abs(hashtext(v.sku)) % 7 = 0 then 0 else 1 + abs(hashtext(v.sku || ':q')) % 12 end,
       true
from public.product_variants v
join public.products p on p.id = v.product_id
where not p.is_demo
on conflict (variant_id) do nothing;

-- Journal d'ouverture cohérent avec les niveaux ci-dessus.
insert into public.stock_movements (variant_id, quantity_delta, resulting_on_hand, reason, note, idempotency_key)
select il.variant_id, il.on_hand, il.on_hand, 'initial', '[DÉMO] Stock initial fictif', 'demo-initial:' || il.variant_id
from public.inventory_levels il
where il.is_demo and il.on_hand > 0
on conflict (idempotency_key) do nothing;

-- Coûts fictifs (≈ 55 % du prix, arrondis à 50 F) pour 3 variantes sur 4.
insert into public.variant_costs (variant_id, cost_price_xof, is_demo)
select v.id, (round(v.price_xof * 0.55 / 50.0) * 50)::bigint, true
from public.product_variants v
join public.products p on p.id = v.product_id
where not p.is_demo and abs(hashtext(v.sku || ':c')) % 4 <> 0
on conflict (variant_id) do nothing;

-- Zones de livraison fictives (quartiers réels de la région de Dakar, tarifs INVENTÉS).
insert into public.delivery_zones (slug, name, description, districts, fee_xof, estimated_delay, is_active, is_demo, position) values
  ('demo-dakar-centre', '[DÉMO] Dakar centre', 'Tarif et délai fictifs — à définir avec CIS-TECH',
   array['Plateau', 'Médina', 'Fann', 'Point E', 'Gueule Tapée', 'Fass', 'Colobane'], 1000, '[DÉMO] délai à confirmer', true, true, 1),
  ('demo-dakar-ouest', '[DÉMO] Dakar ouest', 'Tarif et délai fictifs — à définir avec CIS-TECH',
   array['Almadies', 'Ngor', 'Ouakam', 'Mermoz', 'Sacré-Cœur', 'Yoff', 'Liberté', 'Grand Yoff'], 1500, '[DÉMO] délai à confirmer', true, true, 2),
  ('demo-banlieue', '[DÉMO] Pikine – Guédiawaye', 'Tarif et délai fictifs — à définir avec CIS-TECH',
   array['Pikine', 'Guédiawaye', 'Thiaroye', 'Parcelles Assainies', 'Keur Massar'], 2000, '[DÉMO] délai à confirmer', true, true, 3),
  ('demo-rufisque', '[DÉMO] Rufisque', 'Tarif et délai fictifs — à définir avec CIS-TECH',
   array['Rufisque', 'Bargny', 'Diamniadio'], 2500, '[DÉMO] délai à confirmer', true, true, 4)
on conflict (slug) do nothing;
