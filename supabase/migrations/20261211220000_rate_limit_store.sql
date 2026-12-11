-- Limitation de débit distribuée adossée à PostgreSQL (D-012, D-059).
--
-- Alternative au magasin Redis quand aucun fournisseur Redis n'est souscrit : un compteur par
-- clé et par fenêtre, incrémenté atomiquement (INSERT … ON CONFLICT). Les clés sont déjà
-- pseudonymisées côté serveur (SHA-256 tronqué de l'IP) : aucune adresse IP en clair.
-- Accessible au seul rôle serveur (`service_role`).

create table private.rate_limit_buckets (
  key text primary key check (char_length(key) between 1 and 200),
  count integer not null check (count >= 0),
  reset_at timestamptz not null
);
alter table private.rate_limit_buckets enable row level security;
revoke all on private.rate_limit_buckets from public, anon, authenticated;

create or replace function public.rate_limit_hit(p_key text, p_window_ms integer)
returns table (hit_count integer, reset_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'réservé au serveur' using errcode = '42501';
  end if;
  if p_key is null or char_length(p_key) not between 1 and 200 then
    raise exception 'clé invalide' using errcode = '22023';
  end if;
  if p_window_ms is null or p_window_ms not between 1000 and 86400000 then
    raise exception 'fenêtre invalide' using errcode = '22023';
  end if;

  -- Ménage occasionnel des fenêtres expirées (≈ 1 appel sur 100).
  if random() < 0.01 then
    delete from private.rate_limit_buckets b where b.reset_at < now() - interval '1 hour';
  end if;

  return query
  insert into private.rate_limit_buckets as b (key, count, reset_at)
  values (p_key, 1, now() + make_interval(secs => p_window_ms / 1000.0))
  on conflict (key) do update
     set count = case when b.reset_at <= now() then 1 else b.count + 1 end,
         reset_at = case when b.reset_at <= now()
                         then now() + make_interval(secs => p_window_ms / 1000.0)
                         else b.reset_at end
  returning b.count, b.reset_at;
end;
$$;
revoke all on function public.rate_limit_hit(text, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer) to service_role;
