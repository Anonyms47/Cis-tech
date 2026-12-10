-- Gestion du catalogue par l'équipe (AD-02, D-049).
--
-- Jusqu'ici, l'équipe `catalog.write` pouvait écrire directement les tables produits,
-- variantes et coûts (RLS) : sans verrou de version, sans règle de publication, et sans
-- distinguer une donnée RELEVÉE sur le site officiel d'une donnée MODIFIÉE ensuite.
-- Désormais toute écriture passe par des fonctions contrôlées :
--   * `catalog_product_create`  : brouillon avec une première variante, slug et SKU uniques
--     générés en base ; fictif (`is_demo`) tant que `catalog.real_edits_enabled` est faux ;
--   * `catalog_product_update`  : informations, verrou de version, champs modifiés tracés ;
--   * `catalog_product_set_status` : brouillon / publié / archivé, publication validée en base ;
--   * `catalog_variant_save`    : ajout ou modification d'une variante (prix, prix barré,
--     nom, statut) ; le SKU ne change plus après création (commandes, stock, documents) ;
--   * `catalog_variant_set_cost`: coût d'achat, réservé à `margins.view` + `catalog.write`.
-- Le slug ne change pas après création : aucune redirection n'est encore gérée (D-049).
-- `staff_edited_fields` garde la liste des champs relevés puis modifiés par l'équipe, pour
-- que la boutique ne présente plus ces valeurs comme « relevées sur le site officiel ».

insert into public.settings (key, value, is_public, description) values
  ('catalog.real_edits_enabled', 'false'::jsonb, false,
   'Créations du catalogue réelles autorisées. Tant que false, tout produit créé par l''équipe est fictif [DÉMO].')
on conflict (key) do nothing;

alter table public.products
  add column version integer not null default 1 check (version >= 1),
  add column staff_edited_fields text[] not null default '{}';

-- 1. Plus d'écriture directe : la publication, les versions et la provenance sont des règles.
revoke insert, update, delete on public.products, public.product_variants, public.variant_costs
  from anon, authenticated;

create sequence private.catalog_sku_seq;
revoke all on sequence private.catalog_sku_seq from public, anon, authenticated;

-- 2. Slug unique à partir d'un nom (minuscules, sans accents, tirets).
create or replace function private.unique_product_slug(p_name text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_base text;
  v_slug text;
  v_n integer := 1;
begin
  v_base := trim(both '-' from regexp_replace(lower(extensions.unaccent(coalesce(p_name, ''))),
                                              '[^a-z0-9]+', '-', 'g'));
  v_base := left(coalesce(nullif(v_base, ''), 'produit'), 100);
  v_base := trim(both '-' from v_base);
  v_slug := v_base;
  while exists (select 1 from public.products where slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n;
  end loop;
  return v_slug;
end;
$$;
revoke all on function private.unique_product_slug(text) from public, anon, authenticated;

create or replace function private.next_catalog_sku()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sku text;
begin
  loop
    v_sku := 'CT-' || lpad(nextval('private.catalog_sku_seq')::text, 6, '0');
    exit when not exists (select 1 from public.product_variants where sku = v_sku);
  end loop;
  return v_sku;
end;
$$;
revoke all on function private.next_catalog_sku() from public, anon, authenticated;

create or replace function private.catalog_is_demo()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not coalesce((select value = 'true'::jsonb from public.settings
                       where key = 'catalog.real_edits_enabled'), false);
$$;
revoke all on function private.catalog_is_demo() from public, anon, authenticated;

-- Champs texte facultatifs : chaîne vide = absent.
create or replace function private.clean_text(p_value text, p_max integer)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(btrim(coalesce(p_value, '')), '');
begin
  if v is not null and char_length(v) > p_max then
    raise exception 'texte trop long (% caractères au plus)', p_max
      using errcode = '22023', hint = 'too_long';
  end if;
  return v;
end;
$$;
revoke all on function private.clean_text(text, integer) from public, anon, authenticated;

create or replace function private.catalog_category(p_category_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_category_id is null then return null; end if;
  -- Catégorie active et terminale (les univers de premier niveau regroupent les catégories).
  if not exists (select 1 from public.categories c where c.id = p_category_id and c.is_active)
     or exists (select 1 from public.categories c where c.parent_id = p_category_id) then
    raise exception 'catégorie invalide' using errcode = '23514', hint = 'invalid_category';
  end if;
  return p_category_id;
end;
$$;
revoke all on function private.catalog_category(uuid) from public, anon, authenticated;

create or replace function private.catalog_lock_product(p_product_id uuid, p_expected_version integer)
returns public.products
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products;
begin
  if not private.has_permission('catalog.write') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  select * into v_product from public.products where id = p_product_id for update;
  if not found then
    raise exception 'produit introuvable' using errcode = 'P0002';
  end if;
  if v_product.version is distinct from p_expected_version then
    raise exception 'le produit a changé entre-temps' using errcode = 'P0001', hint = 'version_conflict';
  end if;
  return v_product;
end;
$$;
revoke all on function private.catalog_lock_product(uuid, integer) from public, anon, authenticated;

-- Champs relevés (clés de product_sources.field_provenance) devenus « modifiés par l'équipe ».
create or replace function private.mark_staff_edited(p_product_id uuid, p_fields text[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.products p
     set staff_edited_fields = (
       select coalesce(array_agg(distinct f order by f), '{}')
       from unnest(p.staff_edited_fields || p_fields) f)
   where p.id = p_product_id
     and cardinality(p_fields) > 0
     and exists (select 1 from public.product_sources s where s.product_id = p_product_id);
$$;
revoke all on function private.mark_staff_edited(uuid, text[]) from public, anon, authenticated;

-- 3. Création : brouillon + première variante.
create or replace function public.catalog_product_create(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_price bigint;
  v_product_id uuid;
  v_variant_name text;
  v_sku text;
  v_is_demo boolean := private.catalog_is_demo();
  v_slug text;
begin
  if not private.has_permission('catalog.write') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  if jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'données invalides' using errcode = '22023';
  end if;

  v_name := private.clean_text(p_payload ->> 'name', 200);
  if v_name is null then
    raise exception 'nom obligatoire' using errcode = '22023', hint = 'name_required';
  end if;
  if jsonb_typeof(p_payload -> 'price_xof') is distinct from 'number'
     or (p_payload ->> 'price_xof') !~ '^[0-9]{1,10}$'
     or (p_payload ->> 'price_xof')::bigint <= 0 then
    raise exception 'prix invalide' using errcode = '22023', hint = 'invalid_price';
  end if;
  v_price := (p_payload ->> 'price_xof')::bigint;
  v_variant_name := coalesce(private.clean_text(p_payload ->> 'variant_name', 120), 'Standard');
  v_sku := upper(private.clean_text(p_payload ->> 'sku', 64));
  if v_sku is not null and (v_sku !~ '^[A-Z0-9][A-Z0-9._-]{1,63}$'
                            or exists (select 1 from public.product_variants where sku = v_sku)) then
    raise exception 'SKU invalide ou déjà utilisé' using errcode = '23505', hint = 'sku_taken';
  end if;

  v_slug := private.unique_product_slug(v_name);
  insert into public.products (slug, name, category_id, short_description, description,
                               warranty_months, status, is_demo)
  values (v_slug, v_name,
          private.catalog_category(nullif(p_payload ->> 'category_id', '')::uuid),
          private.clean_text(p_payload ->> 'short_description', 400),
          private.clean_text(p_payload ->> 'description', 8000),
          nullif(p_payload ->> 'warranty_months', '')::integer,
          'draft', v_is_demo)
  returning id into v_product_id;

  insert into public.product_variants (product_id, sku, name, price_xof, is_default, position, status)
  values (v_product_id, coalesce(v_sku, private.next_catalog_sku()), v_variant_name, v_price,
          true, 0, 'active');

  return jsonb_build_object('id', v_product_id, 'slug', v_slug, 'version', 1, 'is_demo', v_is_demo);
end;
$$;
revoke all on function public.catalog_product_create(jsonb) from public, anon;
grant execute on function public.catalog_product_create(jsonb) to authenticated, service_role;

-- 4. Informations du produit.
create or replace function public.catalog_product_update(
  p_product_id uuid,
  p_expected_version integer,
  p_payload jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.products;
  v_new public.products;
  v_name text;
  v_edited text[] := '{}';
begin
  v_old := private.catalog_lock_product(p_product_id, p_expected_version);
  if v_old.status = 'archived' then
    raise exception 'produit archivé : le remettre en brouillon d''abord'
      using errcode = 'P0001', hint = 'archived';
  end if;
  if jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'données invalides' using errcode = '22023';
  end if;
  v_name := private.clean_text(p_payload ->> 'name', 200);
  if v_name is null then
    raise exception 'nom obligatoire' using errcode = '22023', hint = 'name_required';
  end if;

  update public.products
     set name = v_name,
         category_id = private.catalog_category(nullif(p_payload ->> 'category_id', '')::uuid),
         short_description = private.clean_text(p_payload ->> 'short_description', 400),
         description = private.clean_text(p_payload ->> 'description', 8000),
         warranty_months = nullif(p_payload ->> 'warranty_months', '')::integer,
         version = version + 1
   where id = p_product_id
  returning * into v_new;

  if v_new.status = 'active' and v_new.category_id is null then
    raise exception 'un produit publié doit garder une catégorie'
      using errcode = '23514', hint = 'category_required';
  end if;

  if v_new.name is distinct from v_old.name then v_edited := array_append(v_edited, 'name'); end if;
  if v_new.category_id is distinct from v_old.category_id then v_edited := array_append(v_edited, 'category'); end if;
  if v_new.description is distinct from v_old.description
     or v_new.short_description is distinct from v_old.short_description then
    v_edited := array_append(v_edited, 'description');
  end if;
  if v_new.warranty_months is distinct from v_old.warranty_months then
    v_edited := array_append(v_edited, 'warranty');
  end if;
  perform private.mark_staff_edited(p_product_id, v_edited);

  return jsonb_build_object('id', v_new.id, 'version', v_new.version,
                            'changed', to_jsonb(v_edited));
end;
$$;
revoke all on function public.catalog_product_update(uuid, integer, jsonb) from public, anon;
grant execute on function public.catalog_product_update(uuid, integer, jsonb) to authenticated, service_role;

-- 5. Publication, retrait, archivage, restauration.
create or replace function public.catalog_product_set_status(
  p_product_id uuid,
  p_expected_version integer,
  p_status public.publication_status
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products;
begin
  v_product := private.catalog_lock_product(p_product_id, p_expected_version);
  if v_product.status = p_status then
    return jsonb_build_object('id', v_product.id, 'version', v_product.version,
                              'status', v_product.status, 'changed', false);
  end if;
  if p_status = 'active' then
    if v_product.status = 'archived' then
      raise exception 'produit archivé : le remettre en brouillon d''abord'
        using errcode = 'P0001', hint = 'archived';
    end if;
    if v_product.category_id is null then
      raise exception 'catégorie obligatoire pour publier' using errcode = '23514', hint = 'category_required';
    end if;
    if not exists (select 1 from public.product_variants v
                   where v.product_id = p_product_id and v.status = 'active') then
      raise exception 'au moins une variante active pour publier'
        using errcode = '23514', hint = 'variant_required';
    end if;
  end if;

  update public.products
     set status = p_status,
         published_at = case when p_status = 'active' then coalesce(published_at, now()) else published_at end,
         archived_at = case when p_status = 'archived' then now() else null end,
         version = version + 1
   where id = p_product_id
  returning * into v_product;

  return jsonb_build_object('id', v_product.id, 'version', v_product.version,
                            'status', v_product.status, 'changed', true);
end;
$$;
revoke all on function public.catalog_product_set_status(uuid, integer, public.publication_status) from public, anon;
grant execute on function public.catalog_product_set_status(uuid, integer, public.publication_status)
  to authenticated, service_role;

-- 6. Variante : création (p_variant_id null) ou modification.
create or replace function public.catalog_variant_save(
  p_product_id uuid,
  p_expected_version integer,
  p_variant_id uuid,
  p_payload jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products;
  v_old public.product_variants;
  v_new public.product_variants;
  v_name text;
  v_price bigint;
  v_compare bigint;
  v_status public.publication_status;
  v_sku text;
  v_edited text[] := '{}';
begin
  v_product := private.catalog_lock_product(p_product_id, p_expected_version);
  if v_product.status = 'archived' then
    raise exception 'produit archivé : le remettre en brouillon d''abord'
      using errcode = 'P0001', hint = 'archived';
  end if;
  if jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'données invalides' using errcode = '22023';
  end if;

  v_name := coalesce(private.clean_text(p_payload ->> 'name', 120), 'Standard');
  if jsonb_typeof(p_payload -> 'price_xof') is distinct from 'number'
     or (p_payload ->> 'price_xof') !~ '^[0-9]{1,10}$'
     or (p_payload ->> 'price_xof')::bigint <= 0 then
    raise exception 'prix invalide' using errcode = '22023', hint = 'invalid_price';
  end if;
  v_price := (p_payload ->> 'price_xof')::bigint;
  if p_payload -> 'compare_at_price_xof' is null or jsonb_typeof(p_payload -> 'compare_at_price_xof') = 'null' then
    v_compare := null;
  elsif jsonb_typeof(p_payload -> 'compare_at_price_xof') <> 'number'
        or (p_payload ->> 'compare_at_price_xof') !~ '^[0-9]{1,10}$'
        or (p_payload ->> 'compare_at_price_xof')::bigint <= v_price then
    -- Un prix barré n'est affiché que s'il est réel et supérieur au prix courant.
    raise exception 'prix barré invalide' using errcode = '22023', hint = 'invalid_compare_price';
  else
    v_compare := (p_payload ->> 'compare_at_price_xof')::bigint;
  end if;
  v_status := coalesce(nullif(p_payload ->> 'status', ''), 'active')::public.publication_status;
  if v_status = 'draft' then
    raise exception 'statut de variante : active ou archivée' using errcode = '22023';
  end if;

  if p_variant_id is null then
    v_sku := upper(private.clean_text(p_payload ->> 'sku', 64));
    if v_sku is not null and (v_sku !~ '^[A-Z0-9][A-Z0-9._-]{1,63}$'
                              or exists (select 1 from public.product_variants where sku = v_sku)) then
      raise exception 'SKU invalide ou déjà utilisé' using errcode = '23505', hint = 'sku_taken';
    end if;
    insert into public.product_variants (product_id, sku, name, price_xof, compare_at_price_xof,
                                         status, position, is_default)
    values (p_product_id, coalesce(v_sku, private.next_catalog_sku()), v_name, v_price, v_compare,
            v_status,
            coalesce((select max(position) + 1 from public.product_variants where product_id = p_product_id), 0),
            not exists (select 1 from public.product_variants where product_id = p_product_id))
    returning * into v_new;
    v_edited := array['variants'];
  else
    select * into v_old from public.product_variants
     where id = p_variant_id and product_id = p_product_id for update;
    if not found then
      raise exception 'variante introuvable' using errcode = 'P0002';
    end if;
    update public.product_variants
       set name = v_name, price_xof = v_price, compare_at_price_xof = v_compare, status = v_status
     where id = p_variant_id
    returning * into v_new;
    if v_new.price_xof is distinct from v_old.price_xof
       or v_new.compare_at_price_xof is distinct from v_old.compare_at_price_xof then
      v_edited := array_append(v_edited, 'priceXOF');
    end if;
    if v_new.name is distinct from v_old.name or v_new.status is distinct from v_old.status then
      v_edited := array_append(v_edited, 'variants');
    end if;
  end if;

  -- Un produit publié garde au moins une variante active.
  if v_product.status = 'active' and not exists (
       select 1 from public.product_variants where product_id = p_product_id and status = 'active') then
    raise exception 'un produit publié garde au moins une variante active'
      using errcode = '23514', hint = 'last_variant';
  end if;
  -- La variante par défaut reste une variante active quand il en existe une.
  if exists (select 1 from public.product_variants
             where product_id = p_product_id and is_default and status = 'archived')
     and exists (select 1 from public.product_variants where product_id = p_product_id and status = 'active') then
    update public.product_variants set is_default = false where product_id = p_product_id and is_default;
    update public.product_variants set is_default = true
     where id = (select id from public.product_variants
                 where product_id = p_product_id and status = 'active' order by position, sku limit 1);
  end if;

  update public.products set version = version + 1 where id = p_product_id
  returning * into v_product;
  perform private.mark_staff_edited(p_product_id, v_edited);

  return jsonb_build_object('product_id', p_product_id, 'variant_id', v_new.id, 'sku', v_new.sku,
                            'version', v_product.version);
end;
$$;
revoke all on function public.catalog_variant_save(uuid, integer, uuid, jsonb) from public, anon;
grant execute on function public.catalog_variant_save(uuid, integer, uuid, jsonb) to authenticated, service_role;

-- 7. Coût d'achat (null = inconnu, la ligne est supprimée). Jamais visible sans margins.view.
create or replace function public.catalog_variant_set_cost(p_variant_id uuid, p_cost_xof bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (private.has_permission('catalog.write') and private.has_permission('margins.view')) then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  if not exists (select 1 from public.product_variants where id = p_variant_id) then
    raise exception 'variante introuvable' using errcode = 'P0002';
  end if;
  if p_cost_xof is null then
    delete from public.variant_costs where variant_id = p_variant_id;
    return jsonb_build_object('variant_id', p_variant_id, 'cost_xof', null);
  end if;
  if p_cost_xof < 0 or p_cost_xof > 9999999999 then
    raise exception 'coût invalide' using errcode = '22023', hint = 'invalid_cost';
  end if;
  insert into public.variant_costs (variant_id, cost_price_xof, is_demo)
  values (p_variant_id, p_cost_xof, private.catalog_is_demo())
  on conflict (variant_id) do update
    set cost_price_xof = excluded.cost_price_xof, is_demo = excluded.is_demo;
  return jsonb_build_object('variant_id', p_variant_id, 'cost_xof', p_cost_xof);
end;
$$;
revoke all on function public.catalog_variant_set_cost(uuid, bigint) from public, anon;
grant execute on function public.catalog_variant_set_cost(uuid, bigint) to authenticated, service_role;
