-- =====================================================================
-- Recherche et catalogue observé (D-030) : tolérance, synonymes, budget,
-- provenance, compatibilité, images. Exécuté en rôle anon (vitrine).
-- =====================================================================

-- Fonction d'aide : la recherche renvoie-t-elle un produit dont le nom contient `p_name` ?
create function pg_temp.finds(p_query text, p_name text, p_cat text default null,
  p_min integer default null, p_max integer default null) returns boolean
language sql stable as $$
  select exists (
    select 1 from public.search_products(p_query, p_cat, p_min, p_max, 100, 0) s
    join public.products p on p.id = s.product_id
    where p.name ilike '%' || p_name || '%');
$$;
grant execute on function pg_temp.finds(text, text, text, integer, integer) to anon;

begin;
set local role anon;
select tests.assert(pg_temp.finds('ecouteurs', 'AirPods'), 'recherche : synonyme « ecouteurs » → AirPods');
select tests.assert(pg_temp.finds('powerbank', 'Power Bank'), 'recherche : synonyme « powerbank » → Power Bank');
select tests.assert(pg_temp.finds('trepied', 'Trépied'), 'recherche : sans accent → « Trépied »');
select tests.assert(pg_temp.finds('TRÉPIEDS', 'Trépied'), 'recherche : majuscules et accents ignorés');
select tests.assert(pg_temp.finds('airpdos', 'AirPods'), 'recherche : faute de frappe tolérée');
select tests.assert(pg_temp.finds('type c', 'USB-C'), 'recherche : « type c » → USB-C');
select tests.assert(not pg_temp.finds('xqzwv kjhgf', ''), 'recherche : terme sans rapport → aucun résultat');
select tests.assert(
  (select bool_and(v.price_xof <= 5000)
   from public.search_products('', null, null, 5000, 100, 0) s
   join public.product_variants v on v.product_id = s.product_id and v.status = 'active'
   where v.price_xof = (select min(v2.price_xof) from public.product_variants v2
                        where v2.product_id = s.product_id and v2.status = 'active')),
  'recherche : budget maximal respecté (variante la moins chère)');
select tests.assert(
  (select count(*) > 0 from public.search_products('', null, null, 5000, 100, 0)),
  'recherche : budget ≤ 5 000 F CFA renvoie des produits');
select tests.assert(
  (select bool_and(u.slug = 'audio')
   from public.search_products('', 'audio', null, null, 100, 0) s
   join public.products p on p.id = s.product_id
   join public.categories c on c.id = p.category_id
   join public.categories u on u.id = c.parent_id),
  'recherche : filtre d''univers (Audio) cohérent');
select tests.assert(
  (select count(*) = 0 from public.search_products('', null, null, null, 100, 0) s
   join public.products p on p.id = s.product_id where p.status <> 'active'),
  'recherche : aucun produit non publié pour un visiteur');
select tests.assert(
  (select max(total_count) <= 100 and count(*) <= 5 from public.search_products('', null, null, null, 5, 0)),
  'recherche : pagination bornée');
select tests.assert(
  (select count(*) <= 100 from public.search_products('', null, null, null, 100000, 0)),
  'recherche : limite plafonnée à 100');

rollback;

-- Journal des recherches infructueuses (écritures par le serveur uniquement).
begin;
select tests.login(null, 'service_role');
set local role service_role;
select public.record_search_miss('');
select public.record_search_miss(null);
select public.record_search_miss(' a ');
select public.record_search_miss('client@example.com');
select public.record_search_miss('+221 77 000 00 00');
select public.record_search_miss('Câble Lightning Rouge');
select public.record_search_miss('cable   lightning rouge');
reset role;
select tests.login(null, 'anon');
set local role anon;
select tests.assert((select count(*) = 0 from public.search_misses),
  'recherches infructueuses : non lisibles par un visiteur');
commit;
select tests.assert((select count(*) = 1 from public.search_misses),
  'recherches infructueuses : vides, e-mails et téléphones ignorés');
select tests.assert((select occurrences = 2 from public.search_misses where term = 'cable lightning rouge'),
  'recherches infructueuses : terme normalisé et dédoublonné');

-- ---- Catalogue observé : provenance, compatibilité, images ----
select tests.assert(
  (select count(*) = 40 from public.products p where exists (select 1 from public.product_sources s where s.product_id = p.id)),
  'catalogue : 40 produits observés, chacun avec sa provenance');
select tests.assert(
  (select count(*) = 0 from public.products p join public.product_sources s on s.product_id = p.id where p.is_demo),
  'catalogue : produits observés jamais marqués fictifs');
select tests.assert(
  (select count(*) = 0 from public.product_variants v join public.product_sources s on s.product_id = v.product_id
   where v.price_xof <= 0),
  'catalogue : chaque variante observée a un prix positif');
select tests.assert(
  (select count(*) = 0 from public.product_images i join public.product_sources s on s.product_id = i.product_id
   where i.usage_permission is null or i.sha256 is null),
  'catalogue : images observées avec empreinte et statut d''usage');
select tests.assert(
  (select count(*) > 0 and bool_and(c.evidence ilike '%vendeur%') from public.product_compatibility c where c.status = 'confirmed'),
  'catalogue : compatibilités confirmées issues de la déclaration du vendeur');
select tests.assert(
  (select count(*) = 0 from public.inventory_levels l join public.product_variants v on v.id = l.variant_id
   join public.product_sources s on s.product_id = v.product_id where not l.is_demo),
  'catalogue : aucun stock observé (le site n''en publie pas) ; les stocks présents sont fictifs');
