-- =====================================================================
-- CIS-TECH · 0003 · Catalogue
-- Archivage plutôt que suppression : un produit vendu reste référencé par
-- l'historique (les lignes de commande conservent en plus une copie figée).
-- =====================================================================

create type public.publication_status as enum ('draft', 'active', 'archived');

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  slug public.slug not null unique,
  name text not null check (char_length(name) between 1 and 120),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories (id) on delete restrict,
  slug public.slug not null unique,
  name text not null check (char_length(name) between 1 and 120),
  description text,
  position integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_id is distinct from id)
);
create index categories_parent_idx on public.categories (parent_id);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug public.slug not null unique,
  name text not null check (char_length(name) between 1 and 200),
  brand_id uuid references public.brands (id) on delete restrict,
  category_id uuid references public.categories (id) on delete restrict,
  short_description text check (char_length(short_description) <= 400),
  description text,
  status public.publication_status not null default 'draft',
  -- Durée de garantie : inconnue tant que CIS-TECH ne l'a pas communiquée (null = non renseignée).
  warranty_months integer check (warranty_months between 0 and 120),
  is_demo boolean not null default false,
  published_at timestamptz,
  archived_at timestamptz,
  search_vector tsvector generated always as (
    setweight(to_tsvector('french', coalesce(name, '')), 'A') ||
    setweight(to_tsvector('french', coalesce(short_description, '')), 'B')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'active' or published_at is not null),
  check (status <> 'archived' or archived_at is not null)
);
create index products_category_idx on public.products (category_id) where status = 'active';
create index products_brand_idx on public.products (brand_id);
create index products_status_idx on public.products (status, published_at desc);
create index products_search_idx on public.products using gin (search_vector);
create index products_name_trgm_idx on public.products using gin (name extensions.gin_trgm_ops);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete restrict,
  sku text not null unique check (sku ~ '^[A-Z0-9][A-Z0-9._-]{1,63}$'),
  name text not null default 'Standard' check (char_length(name) <= 120),
  -- Options descriptives (ex. {"couleur": "Noir"}) ; pas de logique de prix dedans.
  options jsonb not null default '{}'::jsonb check (jsonb_typeof(options) = 'object'),
  price_xof public.amount_xof not null check (price_xof > 0),
  -- Prix barré : uniquement s'il est réel et supérieur au prix courant.
  compare_at_price_xof public.amount_xof check (compare_at_price_xof > price_xof),
  barcode text,
  weight_grams integer check (weight_grams > 0),
  position integer not null default 0,
  is_default boolean not null default false,
  status public.publication_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index product_variants_product_idx on public.product_variants (product_id);
create unique index product_variants_one_default_idx on public.product_variants (product_id) where is_default;

-- Prix de revient isolés : les clients peuvent lire les variantes, jamais les coûts.
create table public.variant_costs (
  variant_id uuid primary key references public.product_variants (id) on delete cascade,
  cost_price_xof public.amount_xof not null,
  updated_at timestamptz not null default now()
);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete set null,
  storage_path text not null check (storage_path ~ '^[a-z0-9/_.-]+$' and storage_path !~ '\.\.'),
  -- Accessibilité et stabilité de mise en page : obligatoires.
  alt_text text not null check (char_length(alt_text) between 1 and 250),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index product_images_product_idx on public.product_images (product_id, position);

create table public.product_specs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  group_name text,
  label text not null check (char_length(label) <= 120),
  value text not null check (char_length(value) <= 500),
  unit text check (char_length(unit) <= 20),
  position integer not null default 0
);
create index product_specs_product_idx on public.product_specs (product_id, position);

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  slug public.slug not null unique,
  name text not null,
  description text,
  is_published boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create table public.collection_products (
  collection_id uuid not null references public.collections (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  position integer not null default 0,
  primary key (collection_id, product_id)
);
create index collection_products_product_idx on public.collection_products (product_id);

create trigger brands_updated_at before update on public.brands for each row execute function private.set_updated_at();
create trigger categories_updated_at before update on public.categories for each row execute function private.set_updated_at();
create trigger products_updated_at before update on public.products for each row execute function private.set_updated_at();
create trigger product_variants_updated_at before update on public.product_variants for each row execute function private.set_updated_at();
create trigger variant_costs_updated_at before update on public.variant_costs for each row execute function private.set_updated_at();
create trigger collections_updated_at before update on public.collections for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------
-- RLS : lecture publique du catalogue PUBLIÉ uniquement ; écriture équipe.
-- ---------------------------------------------------------------------
alter table public.brands enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.variant_costs enable row level security;
alter table public.product_images enable row level security;
alter table public.product_specs enable row level security;
alter table public.collections enable row level security;
alter table public.collection_products enable row level security;

create or replace function private.is_product_visible(p_product_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.products where id = p_product_id and status = 'active');
$$;
revoke all on function private.is_product_visible(uuid) from public;
grant execute on function private.is_product_visible(uuid) to anon, authenticated, service_role;

create policy brands_read on public.brands for select to anon, authenticated
  using (is_active or (select private.has_permission('catalog.read')));
create policy categories_read on public.categories for select to anon, authenticated
  using (is_active or (select private.has_permission('catalog.read')));
create policy products_read on public.products for select to anon, authenticated
  using (status = 'active' or (select private.has_permission('catalog.read')));
create policy variants_read on public.product_variants for select to anon, authenticated
  using ((status = 'active' and private.is_product_visible(product_id))
         or (select private.has_permission('catalog.read')));
create policy images_read on public.product_images for select to anon, authenticated
  using (private.is_product_visible(product_id) or (select private.has_permission('catalog.read')));
create policy specs_read on public.product_specs for select to anon, authenticated
  using (private.is_product_visible(product_id) or (select private.has_permission('catalog.read')));
create policy collections_read on public.collections for select to anon, authenticated
  using ((is_published and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()))
         or (select private.has_permission('catalog.read')));
create policy collection_products_read on public.collection_products for select to anon, authenticated
  using (private.is_product_visible(product_id) or (select private.has_permission('catalog.read')));
create policy variant_costs_read on public.variant_costs for select to authenticated
  using ((select private.has_permission('margins.view')));

-- Écritures : permission catalog.write (coûts : margins.view + catalog.write).
do $$
declare t text;
begin
  foreach t in array array['brands','categories','products','product_variants','product_images',
                           'product_specs','collections','collection_products']
  loop
    execute format('create policy %I on public.%I for insert to authenticated with check ((select private.has_permission(''catalog.write'')))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select private.has_permission(''catalog.write''))) with check ((select private.has_permission(''catalog.write'')))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select private.has_permission(''catalog.write'')))', t || '_delete', t);
  end loop;
end;
$$;

create policy variant_costs_write on public.variant_costs for all to authenticated
  using ((select private.has_permission('margins.view')) and (select private.has_permission('catalog.write')))
  with check ((select private.has_permission('margins.view')) and (select private.has_permission('catalog.write')));
