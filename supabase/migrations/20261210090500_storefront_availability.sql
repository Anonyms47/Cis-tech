-- Disponibilité publique avec indication de simulation (règle « stock fictif ≠ stock réel »).
-- La fonction d'origine `get_variant_availability` est conservée ; celle-ci ajoute :
--   * `is_simulated` : vrai si le niveau de stock provient de données de démonstration ;
--   * `availability = 'unknown'` quand aucun niveau de stock n'existe (au lieu de « rupture »).
-- Aucune quantité n'est exposée : seulement un état.
create or replace function public.get_storefront_availability(p_variant_ids uuid[])
returns table (variant_id uuid, availability text, is_simulated boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select v.id,
         case
           when il.variant_id is null then 'unknown'
           when il.available <= 0 then 'out_of_stock'
           when il.available <= coalesce(
             (select (value #>> '{}')::integer from public.settings
               where key = 'inventory.low_stock_threshold' and jsonb_typeof(value) = 'number'), 0)
             then 'low_stock'
           else 'in_stock'
         end,
         coalesce(il.is_demo, false)
  from public.product_variants v
  left join public.inventory_levels il on il.variant_id = v.id
  where v.id = any (p_variant_ids[1:500])
    and v.status = 'active'
    and private.is_product_visible(v.product_id);
$$;
revoke all on function public.get_storefront_availability(uuid[]) from public;
grant execute on function public.get_storefront_availability(uuid[]) to anon, authenticated, service_role;
