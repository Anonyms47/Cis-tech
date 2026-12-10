-- Documents de commande (AD-05) : bon de préparation, bon de livraison, reçu.
--
-- Règles (docs/master/specifications/07_ADMINISTRATION.md, D-048) :
--   * numérotation TRANSACTIONNELLE par type et par année de Dakar (BP-2026-000001…) : le
--     compteur est incrémenté dans la même transaction que le document, un échec n'use aucun
--     numéro ;
--   * contenu FIGÉ (snapshot) au moment de l'émission : le document se rend toujours à
--     l'identique, même si la commande change ensuite ;
--   * versions : si la commande a changé depuis le dernier document du même type, une
--     nouvelle version (nouveau numéro) le remplace ; l'ancienne reste consultable ;
--   * annulation avec motif, jamais de suppression ni de réécriture (déclencheur) ;
--   * reçu UNIQUEMENT après paiement vérifié (`payment_state = 'paid'`) ;
--   * aucune facture : le régime fiscal et l'identité légale de CIS-TECH ne sont pas fournis ;
--     l'identité légale vient du paramètre `company.legal_identity` (NULL tant qu'elle n'est
--     pas validée, le document l'indique alors) ;
--   * accès réservé à l'équipe (`orders.read`), émission et annulation `orders.manage` ;
--     événement `document` dans l'historique, jamais montré au client.

insert into public.settings (key, value, is_public, description) values
  ('company.legal_identity', null, false,
   'Identité légale de CIS-TECH pour les documents (raison sociale, NINEA, RCCM, adresse) — à fournir et valider')
on conflict (key) do nothing;

create table public.order_documents (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  kind text not null check (kind in ('preparation', 'delivery_note', 'receipt')),
  number text not null unique check (number ~ '^(BP|BL|RC)-\d{4}-\d{6}$'),
  version integer not null check (version >= 1),
  supersedes_id uuid references public.order_documents (id),
  order_version integer not null,
  snapshot jsonb not null,
  is_demo boolean not null,
  issued_by uuid,
  issued_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid,
  void_reason text,
  unique (order_id, kind, version),
  check ((voided_at is null) = (void_reason is null))
);

create index order_documents_order_idx on public.order_documents (order_id, kind, version desc);
create index order_documents_supersedes_idx on public.order_documents (supersedes_id);

alter table public.order_documents enable row level security;

create policy order_documents_read on public.order_documents for select to authenticated
  using ((select private.has_permission('orders.read')));

revoke all on public.order_documents from anon, authenticated;
grant select on public.order_documents to authenticated;
grant all on public.order_documents to service_role;

-- Immuable : seule l'annulation (une fois) est permise, et seulement par la fonction contrôlée.
create or replace function private.order_documents_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    -- Seule exception : la purge des données FICTIVES de démonstration (purge_demo_data).
    if old.is_demo and current_setting('cis.demo_purge', true) = 'on' then
      return old;
    end if;
    raise exception 'un document émis ne se supprime pas (annulation avec motif)'
      using errcode = '42501';
  end if;
  if old.voided_at is not null
     or new.id <> old.id or new.order_id <> old.order_id or new.kind <> old.kind
     or new.number <> old.number or new.version <> old.version
     or new.supersedes_id is distinct from old.supersedes_id
     or new.order_version <> old.order_version or new.snapshot <> old.snapshot
     or new.is_demo <> old.is_demo or new.issued_by is distinct from old.issued_by
     or new.issued_at <> old.issued_at then
    raise exception 'un document émis ne se modifie pas' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger order_documents_immutable before update or delete on public.order_documents
  for each row execute function private.order_documents_guard();

-- Compteurs par type et par année (Dakar).
create table private.document_sequences (
  prefix text not null,
  year integer not null,
  last_value integer not null default 0,
  primary key (prefix, year)
);
revoke all on private.document_sequences from public, anon, authenticated;

-- Historique : nouvel axe interne.
alter table public.order_events drop constraint order_events_axis_check;
alter table public.order_events add constraint order_events_axis_check
  check (axis in ('commercial', 'fulfillment', 'payment', 'note', 'creation', 'assignment',
                  'document'));

drop policy order_events_read on public.order_events;
create policy order_events_read on public.order_events for select to authenticated
  using ((private.owns_order(order_id) and axis not in ('note', 'assignment', 'document'))
         or (select private.has_permission('orders.read')));

-- Contenu figé d'un document.
create or replace function private.order_document_snapshot(p_order_id uuid, p_kind text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'order_number', o.order_number,
    'placed_at', o.placed_at,
    'source', o.source,
    'contact', jsonb_build_object('name', o.contact_name, 'phone', o.contact_phone::text),
    'delivery', jsonb_build_object(
      'fee_status', o.delivery_fee_status,
      'zone', o.delivery_zone_name,
      'district', o.delivery_address ->> 'district',
      'landmark', o.delivery_address ->> 'landmark',
      'instructions', o.delivery_address ->> 'instructions',
      'secondary_phone', o.delivery_address ->> 'secondary_phone'),
    'customer_note', o.customer_note,
    'payment', jsonb_build_object(
      'method', o.payment_method::text,
      'state', o.payment_state::text,
      'verified_at', (select max(e.created_at) from public.order_events e
                      where e.order_id = o.id and e.axis = 'payment' and e.to_value = 'paid')),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
               'product', oi.product_name, 'variant', oi.variant_name, 'sku', oi.sku,
               'quantity', oi.quantity, 'unit_price_xof', oi.unit_price_xof,
               'line_total_xof', oi.line_total_xof)
             order by oi.created_at, oi.product_name, oi.id)
      from public.order_items oi where oi.order_id = o.id), '[]'::jsonb),
    'subtotal_xof', o.subtotal_xof,
    'delivery_fee_xof', o.delivery_fee_xof,
    'total_xof', o.total_xof,
    'legal_identity', (select s.value from public.settings s where s.key = 'company.legal_identity'),
    'kind', p_kind
  )
  from public.orders o
  where o.id = p_order_id;
$$;
revoke all on function private.order_document_snapshot(uuid, text) from public, anon, authenticated;

-- Émission (idempotente tant que la commande n'a pas changé).
create or replace function public.order_document_issue(p_order_id uuid, p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_latest public.order_documents%rowtype;
  v_prefix text;
  v_year integer;
  v_seq integer;
  v_number text;
  v_id uuid;
  v_version integer;
  v_actor uuid := (select auth.uid());
  v_issuer text;
begin
  if not private.has_permission('orders.manage') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  if p_kind not in ('preparation', 'delivery_note', 'receipt') then
    raise exception 'type de document inconnu' using errcode = '22023';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'commande introuvable' using errcode = 'P0002';
  end if;

  -- Conditions métier : un document ne précède jamais l'étape qu'il atteste.
  if v_order.commercial_status in ('request', 'cancelled') then
    raise exception 'commande non confirmée ou annulée'
      using errcode = 'P0001', hint = 'document_not_available';
  end if;
  if p_kind = 'delivery_note' and v_order.delivery_fee_status = 'not_applicable' then
    raise exception 'remise au comptoir : pas de bon de livraison'
      using errcode = 'P0001', hint = 'document_not_available';
  end if;
  if p_kind = 'receipt' and v_order.payment_state <> 'paid' then
    raise exception 'reçu uniquement après paiement vérifié'
      using errcode = 'P0001', hint = 'payment_not_verified';
  end if;

  select * into v_latest from public.order_documents
  where order_id = p_order_id and kind = p_kind and voided_at is null
  order by version desc limit 1;
  if found and v_latest.order_version = v_order.version then
    return jsonb_build_object('id', v_latest.id, 'number', v_latest.number,
                              'version', v_latest.version, 'created', false);
  end if;

  v_prefix := case p_kind when 'preparation' then 'BP' when 'delivery_note' then 'BL' else 'RC' end;
  v_year := extract(year from (now() at time zone 'Africa/Dakar'))::integer;
  insert into private.document_sequences as s (prefix, year, last_value)
  values (v_prefix, v_year, 1)
  on conflict (prefix, year) do update set last_value = s.last_value + 1
  returning last_value into v_seq;
  v_number := format('%s-%s-%s', v_prefix, v_year, lpad(v_seq::text, 6, '0'));

  select coalesce(max(version), 0) + 1 into v_version
  from public.order_documents where order_id = p_order_id and kind = p_kind;

  select coalesce(nullif(trim(p.display_name), ''), 'Membre de l''équipe') into v_issuer
  from public.profiles p where p.id = v_actor;

  insert into public.order_documents
    (order_id, kind, number, version, supersedes_id, order_version, snapshot, is_demo, issued_by)
  values
    (p_order_id, p_kind, v_number, v_version,
     case when v_latest.id is not null then v_latest.id end,
     v_order.version,
     private.order_document_snapshot(p_order_id, p_kind)
       || jsonb_build_object('issued_by', coalesce(v_issuer, 'Équipe'),
                             'supersedes', v_latest.number),
     v_order.is_demo, v_actor)
  returning id into v_id;

  insert into public.order_events (order_id, axis, from_value, to_value, reason, actor_id, order_version)
  values (p_order_id, 'document', v_latest.number, v_number, p_kind, v_actor, v_order.version);

  return jsonb_build_object('id', v_id, 'number', v_number, 'version', v_version, 'created', true);
end;
$$;
revoke all on function public.order_document_issue(uuid, text) from public, anon;
grant execute on function public.order_document_issue(uuid, text) to authenticated, service_role;

-- Annulation : motif obligatoire, le document reste consultable (marqué annulé).
create or replace function public.order_document_void(p_document_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.order_documents%rowtype;
  v_actor uuid := (select auth.uid());
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not private.has_permission('orders.manage') then
    raise exception 'permission refusée' using errcode = '42501';
  end if;
  if v_reason is null or length(v_reason) > 500 then
    raise exception 'motif obligatoire (500 caractères au plus)'
      using errcode = '22023', hint = 'reason_required';
  end if;
  select * into v_doc from public.order_documents where id = p_document_id for update;
  if not found then
    raise exception 'document introuvable' using errcode = 'P0002';
  end if;
  if v_doc.voided_at is not null then
    raise exception 'document déjà annulé' using errcode = 'P0001', hint = 'already_voided';
  end if;

  update public.order_documents
  set voided_at = now(), voided_by = v_actor, void_reason = v_reason
  where id = p_document_id;

  insert into public.order_events (order_id, axis, from_value, to_value, reason, actor_id, order_version)
  select v_doc.order_id, 'document', v_doc.number, 'void', v_reason, v_actor, o.version
  from public.orders o where o.id = v_doc.order_id;

  return jsonb_build_object('id', v_doc.id, 'number', v_doc.number, 'voided', true);
end;
$$;
revoke all on function public.order_document_void(uuid, text) from public, anon;
grant execute on function public.order_document_void(uuid, text) to authenticated, service_role;

-- Purge de démonstration : documents fictifs supprimés avec leurs commandes fictives.
create or replace function private.purge_demo_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_orders integer;
  v_customers integer;
  v_products integer;
  v_zones integer;
  v_stock integer;
begin
  if (select auth.role()) is distinct from 'service_role' and current_user <> 'postgres' then
    raise exception 'réservé au serveur' using errcode = '42501';
  end if;
  perform set_config('cis.demo_purge', 'on', true);

  delete from public.payments where order_id in (select id from public.orders where is_demo);
  delete from public.shipments where order_id in (select id from public.orders where is_demo);
  delete from public.return_requests where order_id in (select id from public.orders where is_demo);
  delete from public.warranty_claims where order_item_id in
    (select oi.id from public.order_items oi join public.orders o on o.id = oi.order_id where o.is_demo);
  delete from public.order_documents where order_id in (select id from public.orders where is_demo);
  delete from public.order_events where order_id in (select id from public.orders where is_demo);
  delete from public.orders where is_demo;
  get diagnostics v_orders = row_count;
  delete from public.customers where is_demo;
  get diagnostics v_customers = row_count;

  -- Stocks fictifs : journal et niveaux des variantes dont le stock est de démonstration.
  delete from public.stock_movements where variant_id in
    (select variant_id from public.inventory_levels where is_demo)
    or variant_id in (select v.id from public.product_variants v join public.products p on p.id = v.product_id where p.is_demo);
  delete from public.inventory_levels where is_demo or variant_id in
    (select v.id from public.product_variants v join public.products p on p.id = v.product_id where p.is_demo);
  get diagnostics v_stock = row_count;
  delete from public.variant_costs where is_demo;

  delete from public.product_variants where product_id in (select id from public.products where is_demo);
  delete from public.products where is_demo;
  get diagnostics v_products = row_count;
  delete from public.delivery_zones where is_demo;
  get diagnostics v_zones = row_count;

  return jsonb_build_object('orders', v_orders, 'customers', v_customers, 'stock_levels', v_stock,
                            'products', v_products, 'delivery_zones', v_zones);
end;
$$;
revoke all on function private.purge_demo_data() from public;
grant execute on function private.purge_demo_data() to service_role;
