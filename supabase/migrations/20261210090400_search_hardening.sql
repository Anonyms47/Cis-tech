-- Durcissement de la journalisation des recherches infructueuses.
-- La fonction initiale (20261210090100) levait une violation de contrainte sur un terme vide
-- et acceptait des termes d'un caractère sans intérêt analytique. Elle est remplacée :
--   * terme ignoré (aucune écriture) s'il fait moins de 2 caractères une fois normalisé ;
--   * terme tronqué à 80 caractères ; blancs et caractères de contrôle réduits à une espace ;
--   * aucune donnée personnelle évidente : les termes ressemblant à un numéro de téléphone
--     ou à une adresse e-mail ne sont pas conservés.
create or replace function public.record_search_miss(p_term text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_term text := left(btrim(regexp_replace(private.normalize_search(coalesce(p_term, '')), '[[:space:][:cntrl:]]+', ' ', 'g')), 80);
begin
  if char_length(v_term) < 2
     or v_term ~ '@'
     or regexp_replace(v_term, '[^0-9]', '', 'g') ~ '^[0-9]{7,}$' then
    return;
  end if;
  insert into public.search_misses (term)
  values (v_term)
  on conflict (term) do update
    set occurrences = public.search_misses.occurrences + 1, last_seen_at = now();
end;
$$;
revoke all on function public.record_search_miss(text) from public;
grant execute on function public.record_search_miss(text) to anon, authenticated, service_role;
