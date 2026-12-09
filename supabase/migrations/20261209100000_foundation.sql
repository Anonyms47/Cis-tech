-- =====================================================================
-- CIS-TECH · 0001 · Fondations
-- Conventions (docs/DATABASE_SCHEMA.md) :
--   * clés primaires uuid (gen_random_uuid) ; journaux en bigint identity ;
--   * montants : bigint, suffixe _xof, entiers de francs CFA, jamais de flottants ;
--   * horodatage : timestamptz (stocké en UTC, affiché en Africa/Dakar) ;
--   * is_demo : marque toute donnée fictive de démonstration ;
--   * fonctions internes dans le schéma `private`, non exposé par l'API.
-- =====================================================================

create extension if not exists citext with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

-- Mise à jour automatique de updated_at.
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Formats réutilisés.
create domain public.slug as text
  check (value ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(value) <= 120);

create domain public.amount_xof as bigint
  check (value >= 0 and value <= 1000000000);

create domain public.phone_e164 as text
  check (value ~ '^\+[1-9][0-9]{7,14}$');

-- ---------------------------------------------------------------------
-- Paramètres commerciaux administrables.
-- Les valeurs inconnues restent NULL : aucune règle commerciale n'est inventée
-- (docs/BUSINESS_RULES.md). RLS définies dans la migration RBAC.
-- ---------------------------------------------------------------------
create table public.settings (
  key text primary key check (key ~ '^[a-z]+(\.[a-z0-9_]+)+$'),
  value jsonb,
  is_public boolean not null default false,
  description text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create trigger settings_updated_at before update on public.settings
  for each row execute function private.set_updated_at();

insert into public.settings (key, value, is_public, description) values
  ('commerce.free_delivery_threshold_xof', null, true, 'Seuil de livraison gratuite (F CFA) — inconnu, par zone ?'),
  ('commerce.min_order_xof', null, true, 'Montant minimum de commande — inconnu'),
  ('inventory.low_stock_threshold', null, false, 'Seuil « stock limité » affiché aux clients — inconnu'),
  ('payments.cash_on_delivery_enabled', null, true, 'Paiement à la livraison actif — à confirmer'),
  ('payments.wave_enabled', 'false'::jsonb, true, 'Wave : désactivé tant qu''aucun compte marchand n''est confirmé'),
  ('payments.orange_money_enabled', 'false'::jsonb, true, 'Orange Money : désactivé tant qu''aucun compte marchand n''est confirmé'),
  ('contact.whatsapp_e164', null, true, 'Numéro WhatsApp officiel — à fournir par CIS-TECH, ignoré en démonstration'),
  ('returns.window_days', null, true, 'Délai de retour (jours) — politique inconnue'),
  ('orders.reservation_ttl_minutes', null, false, 'Durée de réservation du stock d''une commande non confirmée — inconnue');
