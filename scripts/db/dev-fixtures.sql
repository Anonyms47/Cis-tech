-- =====================================================================
-- Base de DÉVELOPPEMENT locale uniquement (D-027, D-028) — jamais en préproduction/production.
-- * Rôle de connexion `app_server` : peut endosser anon / authenticated / service_role
--   (équivalent du rôle `authenticator` de Supabase). Aucun mot de passe : connexion
--   locale par socket/localhost en mode trust, base inaccessible hors de la machine.
-- * Comptes d'équipe FICTIFS (domaine réservé .invalid). Aucun mot de passe en base :
--   l'adaptateur de démonstration compare au secret DEMO_STAFF_PASSWORD (environnement).
-- =====================================================================
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'app_server') then
    create role app_server login noinherit;
  end if;
end $$;
grant anon, authenticated, service_role to app_server;

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-000000000001', 'direction@demo.cis-tech.invalid'),
  ('d0000000-0000-4000-8000-000000000002', 'gestion@demo.cis-tech.invalid'),
  ('d0000000-0000-4000-8000-000000000003', 'catalogue@demo.cis-tech.invalid'),
  ('d0000000-0000-4000-8000-000000000004', 'commandes@demo.cis-tech.invalid'),
  ('d0000000-0000-4000-8000-000000000005', 'service-client@demo.cis-tech.invalid')
on conflict (id) do nothing;

insert into public.staff_members (user_id, role_code) values
  ('d0000000-0000-4000-8000-000000000001', 'owner'),
  ('d0000000-0000-4000-8000-000000000002', 'manager'),
  ('d0000000-0000-4000-8000-000000000003', 'catalog_editor'),
  ('d0000000-0000-4000-8000-000000000004', 'order_operator'),
  ('d0000000-0000-4000-8000-000000000005', 'support')
on conflict (user_id) do update set role_code = excluded.role_code, is_active = true;

update public.profiles set display_name = '[DÉMO] ' || initcap(split_part(u.email, '@', 1))
from auth.users u where u.id = profiles.id and u.email like '%@demo.cis-tech.invalid';
