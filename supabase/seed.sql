-- =====================================================================
-- CIS-TECH · Données de DÉMONSTRATION (fictives)
-- Toutes les lignes portent is_demo = true et le préfixe « [DÉMO] ».
-- Aucun prix, stock, avis ou client réel. Les montants sont des valeurs
-- de test arbitraires, à ne JAMAIS présenter comme des prix CIS-TECH.
-- Réinitialisation : `supabase db reset` (local) ou private.purge_demo_data().
-- =====================================================================

-- Catégories issues de l'offre publique décrite dans le brief (libellés à valider).
insert into public.categories (slug, name, position) values
  ('ecouteurs-casques', 'Écouteurs et casques', 1),
  ('batteries-externes', 'Batteries externes', 2),
  ('chargeurs', 'Chargeurs', 3),
  ('lampes-selfie', 'Lampes selfie', 4),
  ('coques', 'Coques', 5),
  ('gadgets', 'Gadgets électroniques', 6),
  ('accessoires', 'Accessoires technologiques', 7)
on conflict (slug) do nothing;

insert into public.brands (slug, name) values ('marque-demo', '[DÉMO] Marque fictive')
on conflict (slug) do nothing;

with p as (
  insert into public.products (slug, name, brand_id, category_id, short_description, status, published_at, is_demo)
  values
    ('demo-ecouteurs-sans-fil', '[DÉMO] Écouteurs sans fil — produit fictif',
     (select id from public.brands where slug = 'marque-demo'),
     (select id from public.categories where slug = 'ecouteurs-casques'),
     'Fiche fictive destinée aux tests. Caractéristiques non contractuelles.', 'active', now(), true),
    ('demo-batterie-externe', '[DÉMO] Batterie externe — produit fictif',
     (select id from public.brands where slug = 'marque-demo'),
     (select id from public.categories where slug = 'batteries-externes'),
     'Fiche fictive destinée aux tests. Caractéristiques non contractuelles.', 'active', now(), true)
  on conflict (slug) do nothing
  returning id, slug
)
insert into public.product_variants (product_id, sku, name, price_xof, is_default)
select id,
       case slug when 'demo-ecouteurs-sans-fil' then 'DEMO-EAR-001' else 'DEMO-PWR-001' end,
       'Standard',
       case slug when 'demo-ecouteurs-sans-fil' then 10000 else 20000 end, -- valeurs de test arbitraires
       true
from p;

insert into public.product_specs (product_id, label, value, position)
select id, 'Statut', 'Donnée fictive de démonstration', 0 from public.products where is_demo;

insert into public.inventory_levels (variant_id, on_hand)
select v.id, 10 from public.product_variants v
join public.products p on p.id = v.product_id where p.is_demo
on conflict (variant_id) do nothing;

insert into public.delivery_zones (slug, name, description, fee_xof, is_active, is_demo) values
  ('demo-zone-a', '[DÉMO] Zone A', 'Zone fictive — tarifs réels à définir avec CIS-TECH', 1000, true, true),
  ('demo-zone-b', '[DÉMO] Zone B', 'Zone fictive — tarifs réels à définir avec CIS-TECH', 2000, true, true)
on conflict (slug) do nothing;
