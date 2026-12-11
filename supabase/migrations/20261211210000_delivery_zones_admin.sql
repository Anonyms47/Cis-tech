-- Zones de livraison administrables (CO-05, D-057).
--
-- L'équipe autorisée (`delivery.manage`) crée et modifie les zones : nom, communes/quartiers,
-- frais, délai annoncé, activation. Frais inconnus = « à confirmer » (jamais 0 implicite) :
-- une zone peut être active sans tarif, le moteur de commande enregistre alors un tarif
-- inconnu. Écriture par fonction uniquement (verrou de version, journal d'audit existant).
-- En démonstration, les zones créées sont fictives (is_demo) et purgées ; aucune zone n'est
-- présentée comme un tarif réel de CIS-TECH.

alter table public.delivery_zones
  add column version integer not null default 1,
  add column updated_by uuid references auth.users (id) on delete set null,
  add constraint delivery_zones_name_check check (char_length(btrim(name)) between 2 and 80),
  add constraint delivery_zones_delay_check check (char_length(estimated_delay) <= 80),
  add constraint delivery_zones_description_check check (char_length(description) <= 300),
  add constraint delivery_zones_districts_check check (cardinality(districts) <= 60);
-- Tarif inconnu autorisé pour une zone active (« à confirmer »).
alter table public.delivery_zones drop constraint delivery_zones_check;
create unique index delivery_zones_name_key
  on public.delivery_zones (private.normalize_search(btrim(name)));

drop policy delivery_zones_write on public.delivery_zones;
revoke insert, update, delete, truncate on public.delivery_zones from anon, authenticated;

create or replace function public.delivery_zone_save(
  p_zone_id uuid,
  p_expected_version integer,
  p_name text,
  p_districts text[],
  p_fee_xof bigint,
  p_estimated_delay text,
  p_description text,
  p_is_active boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_zone public.delivery_zones;
  v_name text := private.clean_text(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'), 80);
  v_delay text := nullif(private.clean_text(regexp_replace(coalesce(p_estimated_delay, ''), '\s+', ' ', 'g'), 80), '');
  v_description text := nullif(private.clean_text(regexp_replace(coalesce(p_description, ''), '\s+', ' ', 'g'), 300), '');
  v_districts text[];
  v_demo boolean := private.catalog_is_demo();
  v_slug text;
  v_id uuid;
  v_version integer;
begin
  if not private.has_permission('delivery.manage') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  if v_name is null or char_length(v_name) < 2 then
    raise exception 'nom obligatoire' using errcode = '22023', hint = 'zone_name_required';
  end if;
  if p_fee_xof is not null and (p_fee_xof < 0 or p_fee_xof > 100000) then
    raise exception 'tarif invalide' using errcode = '22023', hint = 'invalid_fee';
  end if;
  -- Quartiers : espaces réduits, vides retirés, doublons supprimés (accents et casse ignorés).
  select coalesce(array_agg(d order by first_pos), '{}') into v_districts
    from (select min(ord) as first_pos, min(d) as d
            from (select regexp_replace(btrim(x), '\s+', ' ', 'g') as d, ord
                    from unnest(coalesce(p_districts, '{}')) with ordinality as t(x, ord)) s
           where d <> '' and char_length(d) <= 60
           group by private.normalize_search(d)) u;
  if cardinality(v_districts) > 60 then
    raise exception 'trop de quartiers' using errcode = '22023', hint = 'too_many_districts';
  end if;
  if coalesce(p_is_active, false) and cardinality(v_districts) = 0 then
    raise exception 'quartiers obligatoires pour une zone active' using errcode = '22023', hint = 'districts_required';
  end if;
  if exists (select 1 from public.delivery_zones
              where private.normalize_search(btrim(name)) = private.normalize_search(v_name)
                and id is distinct from p_zone_id) then
    raise exception 'nom déjà utilisé' using errcode = '23505', hint = 'zone_exists';
  end if;

  if p_zone_id is null then
    v_slug := trim(both '-' from regexp_replace(lower(private.normalize_search(v_name)), '[^a-z0-9]+', '-', 'g'));
    if v_slug = '' then v_slug := 'zone'; end if;
    while exists (select 1 from public.delivery_zones where slug = v_slug) loop
      v_slug := v_slug || '-' || substr(gen_random_uuid()::text, 1, 4);
    end loop;
    insert into public.delivery_zones
      (slug, name, description, districts, fee_xof, estimated_delay, is_active, is_demo, position, updated_by)
    values
      (v_slug, v_name, v_description, v_districts, p_fee_xof, v_delay, coalesce(p_is_active, false), v_demo,
       coalesce((select max(position) + 1 from public.delivery_zones), 0), auth.uid())
    returning id, version into v_id, v_version;
  else
    select * into v_zone from public.delivery_zones where id = p_zone_id for update;
    if not found then
      raise exception 'zone introuvable' using errcode = 'P0002';
    end if;
    if v_zone.version <> p_expected_version then
      raise exception 'zone modifiée entre-temps' using errcode = 'P0001', hint = 'version_conflict';
    end if;
    -- En démonstration, les zones non fictives restent intouchables.
    if not v_zone.is_demo and v_demo then
      raise exception 'zone non fictive' using errcode = 'P0001', hint = 'source_zone';
    end if;
    update public.delivery_zones
       set name = v_name, description = v_description, districts = v_districts, fee_xof = p_fee_xof,
           estimated_delay = v_delay, is_active = coalesce(p_is_active, false),
           version = version + 1, updated_by = auth.uid()
     where id = p_zone_id
    returning id, version into v_id, v_version;
  end if;
  return jsonb_build_object('id', v_id, 'version', v_version, 'is_demo', v_demo);
end;
$$;
revoke all on function public.delivery_zone_save(uuid, integer, text, text[], bigint, text, text, boolean) from public, anon;
grant execute on function public.delivery_zone_save(uuid, integer, text, text[], bigint, text, text, boolean)
  to authenticated, service_role;
