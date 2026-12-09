-- =====================================================================
-- CIS-TECH · 0002 · Rôles, permissions, profils
-- La matrice rôle → permissions fait foi ici. Les rôles proposés sont
-- PROVISOIRES (organisation réelle de CIS-TECH à confirmer).
-- =====================================================================

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.profiles is 'Profil applicatif de chaque compte (client ou équipe).';

create table public.roles (
  code text primary key check (code ~ '^[a-z_]+$'),
  label text not null,
  description text
);

create table public.permissions (
  code text primary key check (code ~ '^[a-z]+\.[a-z_]+$'),
  description text not null
);

create table public.role_permissions (
  role_code text not null references public.roles (code) on delete cascade,
  permission_code text not null references public.permissions (code) on delete cascade,
  primary key (role_code, permission_code)
);

-- Membres de l'équipe : un compte = au plus un rôle. Les clients n'y figurent pas.
create table public.staff_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role_code text not null references public.roles (code) on delete restrict,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index staff_members_role_idx on public.staff_members (role_code);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger staff_members_updated_at before update on public.staff_members
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------
-- Référentiel (synchronisé avec src/server/auth/permissions.ts — test dédié)
-- ---------------------------------------------------------------------
insert into public.permissions (code, description) values
  ('dashboard.view', 'Consulter le tableau de bord'),
  ('catalog.read', 'Consulter le catalogue complet (brouillons inclus)'),
  ('catalog.write', 'Créer et modifier produits, catégories, collections, marques'),
  ('inventory.read', 'Consulter les stocks et mouvements'),
  ('inventory.adjust', 'Enregistrer des mouvements de stock'),
  ('orders.read', 'Consulter les commandes'),
  ('orders.manage', 'Traiter les commandes, livraisons et paiements'),
  ('customers.read', 'Consulter les clients'),
  ('customers.manage', 'Modifier les clients'),
  ('promotions.manage', 'Gérer promotions et codes'),
  ('media.manage', 'Gérer la médiathèque'),
  ('delivery.manage', 'Gérer les zones de livraison'),
  ('warranties.manage', 'Traiter retours et garanties'),
  ('reports.view', 'Consulter statistiques et rapports'),
  ('margins.view', 'Consulter les prix de revient et marges'),
  ('settings.manage', 'Modifier les paramètres commerciaux'),
  ('users.manage', 'Gérer les membres de l''équipe et leurs rôles'),
  ('audit.read', 'Consulter le journal d''audit');

insert into public.roles (code, label, description) values
  ('owner', 'Direction', 'Accès complet (proposition à valider).'),
  ('manager', 'Gestion', 'Exploitation quotidienne sans gestion des accès.'),
  ('catalog_editor', 'Catalogue', 'Produits, médias, stocks en lecture.'),
  ('order_operator', 'Commandes', 'Traitement des commandes et livraisons.'),
  ('support', 'Service client', 'Consultation commandes/clients, retours et garanties.');

insert into public.role_permissions (role_code, permission_code)
select 'owner', code from public.permissions;

insert into public.role_permissions (role_code, permission_code)
select 'manager', code from public.permissions
where code not in ('users.manage', 'audit.read', 'margins.view');

insert into public.role_permissions (role_code, permission_code) values
  ('catalog_editor', 'dashboard.view'), ('catalog_editor', 'catalog.read'),
  ('catalog_editor', 'catalog.write'), ('catalog_editor', 'media.manage'),
  ('catalog_editor', 'inventory.read'),
  ('order_operator', 'dashboard.view'), ('order_operator', 'orders.read'),
  ('order_operator', 'orders.manage'), ('order_operator', 'customers.read'),
  ('order_operator', 'inventory.read'), ('order_operator', 'catalog.read'),
  ('support', 'dashboard.view'), ('support', 'orders.read'), ('support', 'customers.read'),
  ('support', 'warranties.manage'), ('support', 'catalog.read');

-- ---------------------------------------------------------------------
-- Fonctions d'autorisation (SECURITY DEFINER, search_path verrouillé)
-- ---------------------------------------------------------------------
create or replace function private.has_permission(required text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.staff_members sm
    join public.role_permissions rp on rp.role_code = sm.role_code
    where sm.user_id = (select auth.uid())
      and sm.is_active
      and rp.permission_code = required
  );
$$;

create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff_members
    where user_id = (select auth.uid()) and is_active
  );
$$;

-- Point d'entrée RPC utilisé par le serveur Next.js (requirePermission).
create or replace function public.has_permission(required text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select private.has_permission(required);
$$;

revoke all on function private.has_permission(text) from public;
revoke all on function private.is_staff() from public;
-- anon en a besoin : les politiques RLS sont évaluées avec les droits du rôle appelant.
grant execute on function private.has_permission(text) to anon, authenticated, service_role;
grant execute on function private.is_staff() to anon, authenticated, service_role;
revoke all on function public.has_permission(text) from public, anon;
grant execute on function public.has_permission(text) to authenticated;

-- Création automatique du profil à l'inscription.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.staff_members enable row level security;

create policy profiles_select_own on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.has_permission('customers.read')));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy roles_staff_read on public.roles for select to authenticated
  using ((select private.is_staff()));
create policy permissions_staff_read on public.permissions for select to authenticated
  using ((select private.is_staff()));
create policy role_permissions_staff_read on public.role_permissions for select to authenticated
  using ((select private.is_staff()));

-- Un membre voit sa propre fiche ; la gestion des accès exige users.manage.
create policy staff_select on public.staff_members for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_permission('users.manage')));
create policy staff_insert on public.staff_members for insert to authenticated
  with check ((select private.has_permission('users.manage')));
-- Anti-escalade : on ne modifie ni ne supprime sa propre fiche.
create policy staff_update on public.staff_members for update to authenticated
  using ((select private.has_permission('users.manage')) and user_id <> (select auth.uid()))
  with check ((select private.has_permission('users.manage')) and user_id <> (select auth.uid()));
create policy staff_delete on public.staff_members for delete to authenticated
  using ((select private.has_permission('users.manage')) and user_id <> (select auth.uid()));

-- Paramètres : lecture publique des clés marquées publiques ; écriture settings.manage.
alter table public.settings enable row level security;
create policy settings_read on public.settings for select to anon, authenticated
  using (is_public or (select private.has_permission('settings.manage')));
create policy settings_update on public.settings for update to authenticated
  using ((select private.has_permission('settings.manage')))
  with check ((select private.has_permission('settings.manage')));
