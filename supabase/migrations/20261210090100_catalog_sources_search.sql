-- =====================================================================
-- CIS-TECH · 0011 · Provenance du catalogue, compatibilité, recherche
-- Spécification 04 (ST-02, ST-03, ST-04) et 12.
--  * Le catalogue observé sur le site officiel est importé avec sa provenance.
--  * Les données de démonstration restent marquées is_demo et ne sont jamais
--    fusionnées avec un produit observé.
--  * Recherche : texte intégral français sans accents + trigrammes + synonymes
--    administrables. Prix et disponibilité ne sont jamais indexés.
-- =====================================================================

create extension if not exists unaccent with schema extensions;

-- unaccent() n'est pas IMMUTABLE (dictionnaire modifiable) : enveloppe figée sur le
-- dictionnaire par défaut, nécessaire aux colonnes générées et aux index.
create or replace function private.normalize_search(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(p_text, '')));
$$;
grant execute on function private.normalize_search(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Univers (regroupement visuel) : catégories racines. Les catégories du site
-- officiel deviennent des sous-catégories et conservent leur libellé exact.
-- ---------------------------------------------------------------------
alter table public.categories
  add column source_label text,
  add column is_universe boolean not null default false,
  add constraint categories_universe_root check (not is_universe or parent_id is null);

-- ---------------------------------------------------------------------
-- Provenance par produit (un enregistrement source = un produit).
-- ---------------------------------------------------------------------
create table public.product_sources (
  product_id uuid primary key references public.products (id) on delete cascade,
  source_system text not null check (source_system in ('cis-tech.store', 'admin', 'import')),
  source_id text,
  source_url text not null check (source_url ~ '^https://'),
  observed_at timestamptz not null,
  verification_status text not null check (verification_status in ('observed', 'verified', 'pending', 'conflict')),
  field_provenance jsonb not null default '{}'::jsonb check (jsonb_typeof(field_provenance) = 'object'),
  raw jsonb not null check (jsonb_typeof(raw) = 'object'),
  imported_at timestamptz not null default now(),
  unique (source_system, source_id, product_id)
);
create index product_sources_lookup_idx on public.product_sources (source_system, source_id);

alter table public.products
  -- Disponibilité AFFICHÉE par la source (≠ stock physique interne).
  add column source_availability text not null default 'unknown'
    check (source_availability in ('unknown', 'displayed_available', 'displayed_unavailable')),
  -- Champs de recherche dérivés (pas d'information commerciale).
  add column search_text text generated always as (
    private.normalize_search(coalesce(name, '') || ' ' || coalesce(short_description, '') || ' ' || coalesce(description, ''))
  ) stored;

-- Le vecteur d'origine (0003) n'indexait que nom + résumé, avec accents : remplacé.
drop index if exists public.products_search_idx;
alter table public.products drop column search_vector;
alter table public.products add column search_vector tsvector generated always as (
  setweight(to_tsvector('french', private.normalize_search(name)), 'A') ||
  setweight(to_tsvector('french', private.normalize_search(short_description)), 'B') ||
  setweight(to_tsvector('french', private.normalize_search(description)), 'C')
) stored;
create index products_search_idx on public.products using gin (search_vector);
create index products_search_text_trgm_idx on public.products using gin (search_text extensions.gin_trgm_ops);

-- Images : provenance et droits d'usage.
alter table public.product_images
  add column source_url text check (source_url is null or source_url ~ '^https://'),
  add column usage_permission text not null default 'unknown'
    check (usage_permission in ('unknown', 'authorized', 'restricted')),
  add column sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$');

-- ---------------------------------------------------------------------
-- Appareils et compatibilité (ST-04) : uniquement des relations établies.
-- Jamais de déduction automatique par la connectique.
-- ---------------------------------------------------------------------
create table public.device_models (
  id uuid primary key default gen_random_uuid(),
  slug public.slug not null unique,
  name text not null check (char_length(name) between 1 and 120),
  family text check (char_length(family) <= 60),
  created_at timestamptz not null default now()
);

create table public.product_compatibility (
  product_id uuid not null references public.products (id) on delete cascade,
  device_model_id uuid not null references public.device_models (id) on delete cascade,
  status text not null check (status in ('confirmed', 'incompatible', 'unknown')),
  -- Preuve : ex. « Modèle proposé à la vente par CIS-TECH (site officiel) ».
  evidence text not null check (char_length(evidence) between 3 and 300),
  source_url text,
  created_at timestamptz not null default now(),
  primary key (product_id, device_model_id)
);
create index product_compatibility_device_idx on public.product_compatibility (device_model_id);

-- Synonymes administrables : un terme saisi est élargi à ses équivalents.
create table public.search_synonyms (
  id uuid primary key default gen_random_uuid(),
  term text not null unique check (term = private.normalize_search(term) and char_length(term) between 2 and 60),
  expansions text[] not null check (cardinality(expansions) between 1 and 12),
  created_at timestamptz not null default now()
);

-- Recherches sans résultat, agrégées par terme normalisé : aucune donnée personnelle.
create table public.search_misses (
  term text primary key check (char_length(term) between 1 and 80),
  occurrences integer not null default 1 check (occurrences > 0),
  last_seen_at timestamptz not null default now()
);

alter table public.product_sources enable row level security;
alter table public.device_models enable row level security;
alter table public.product_compatibility enable row level security;
alter table public.search_synonyms enable row level security;
alter table public.search_misses enable row level security;

create policy product_sources_read on public.product_sources for select to anon, authenticated
  using (private.is_product_visible(product_id) or (select private.has_permission('catalog.read')));
create policy device_models_read on public.device_models for select to anon, authenticated using (true);
create policy product_compatibility_read on public.product_compatibility for select to anon, authenticated
  using (private.is_product_visible(product_id) or (select private.has_permission('catalog.read')));
create policy search_synonyms_read on public.search_synonyms for select to anon, authenticated using (true);
create policy search_misses_read on public.search_misses for select to authenticated
  using ((select private.has_permission('reports.view')));

do $$
declare t text;
begin
  foreach t in array array['product_sources','device_models','product_compatibility','search_synonyms']
  loop
    execute format('create policy %I on public.%I for all to authenticated using ((select private.has_permission(''catalog.write''))) with check ((select private.has_permission(''catalog.write'')))', t || '_write', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- Recherche publique. SECURITY INVOKER : la RLS de l'appelant s'applique.
-- Pertinence = texte intégral (racinisation française) + similarité trigramme
-- (fautes de frappe) ; synonymes appliqués au terme normalisé.
-- ---------------------------------------------------------------------
create or replace function public.search_products(
  p_query text,
  p_category_slug text default null,
  p_min_price integer default null,
  p_max_price integer default null,
  p_limit integer default 24,
  p_offset integer default 0
) returns table (product_id uuid, rank real, total_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select private.normalize_search(trim(coalesce(p_query, ''))) as term
  ), expanded as (
    select q.term,
           array_to_string(array(
             select distinct private.normalize_search(e)
             from (select unnest(s.expansions) as e from public.search_synonyms s
                   where q.term <> '' and (q.term = s.term or q.term like '%' || s.term || '%')
                   union all select q.term) x
             where x.e <> ''
           ), ' ') as terms
    from q
  ), tsq as (
    select e.term,
           e.terms,
           case when e.term = '' then null
                else websearch_to_tsquery('french', replace(e.terms, ' ', ' or ')) end as query
    from expanded e
  ), matches as (
    select p.id,
           (case when t.query is null then 0 else ts_rank(p.search_vector, t.query) end
            + extensions.word_similarity(t.term, p.search_text)) as rank
    from public.products p
    cross join tsq t
    left join public.categories c on c.id = p.category_id
    left join public.categories u on u.id = c.parent_id
    where (t.term = '' or (t.query is not null and p.search_vector @@ t.query)
           or extensions.word_similarity(t.term, p.search_text) >= 0.45)
      and (p_category_slug is null or c.slug = p_category_slug or u.slug = p_category_slug)
      and (p_min_price is null or exists (select 1 from public.product_variants v
            where v.product_id = p.id and v.status = 'active' and v.price_xof >= p_min_price))
      and (p_max_price is null or exists (select 1 from public.product_variants v
            where v.product_id = p.id and v.status = 'active' and v.price_xof <= p_max_price))
  )
  select m.id, m.rank::real, count(*) over () as total_count
  from matches m
  order by m.rank desc, m.id
  limit least(greatest(coalesce(p_limit, 24), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;
grant execute on function public.search_products(text, text, integer, integer, integer, integer) to anon, authenticated, service_role;

-- Comptage des recherches infructueuses (terme normalisé, tronqué, sans identifiant).
create or replace function public.record_search_miss(p_term text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.search_misses (term)
  values (left(private.normalize_search(trim(p_term)), 80))
  on conflict (term) do update set occurrences = public.search_misses.occurrences + 1, last_seen_at = now();
$$;
revoke all on function public.record_search_miss(text) from public;
grant execute on function public.record_search_miss(text) to anon, authenticated, service_role;
