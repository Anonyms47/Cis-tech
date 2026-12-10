-- =====================================================================
-- Documents de commande (20261210140000) : droits, conditions d'émission, numérotation,
-- contenu figé, versions, annulation, immuabilité, confidentialité, purge de démonstration.
-- Identités et produit fictifs propres à ce fichier.
-- =====================================================================
\set op   '''80000000-0000-4000-8000-000000000001'''
\set sup  '''80000000-0000-4000-8000-000000000002'''
\set cat  '''80000000-0000-4000-8000-000000000003'''

insert into auth.users (id, email) values
  (:op, 'op-doc@demo.cis-tech.invalid'), (:sup, 'sup-doc@demo.cis-tech.invalid'),
  (:cat, 'cat-doc@demo.cis-tech.invalid');
insert into public.staff_members (user_id, role_code, is_active) values
  (:op, 'order_operator', true), (:sup, 'support', true), (:cat, 'catalog_editor', true);
update public.profiles set display_name = '[TEST] Opérateur documents' where id = :op;

insert into public.products (slug, name, status, published_at, is_demo)
values ('test-documents', '[TEST] Produit documents', 'active', now(), true);
insert into public.product_variants (product_id, sku, name, price_xof, is_default)
select id, 'TEST-DOC-001', 'Standard', 4000, true from public.products where slug = 'test-documents';
insert into public.inventory_levels (variant_id, on_hand, reserved, is_demo)
select id, 10, 0, true from public.product_variants where sku = 'TEST-DOC-001';

create function pg_temp.sale(p_key text, p_handover text, p_paid boolean, p_payment text) returns uuid
language sql as $$
  select (public.quick_sale(jsonb_build_object(
    'lines', jsonb_build_array(jsonb_build_object(
      'variant_id', (select id from public.product_variants where sku = 'TEST-DOC-001'), 'quantity', 2)),
    'contact', jsonb_build_object('name', '[TEST] Client documents', 'phone', '+221770000088'),
    'channel', 'phone', 'payment_method', p_payment), p_key, p_handover, p_paid) ->> 'order_id')::uuid
$$;

-- Une commande à livrer (non payée) et une remise au comptoir (payée, clôturée).
begin;
select tests.login(:op);
set local role authenticated;
create table pg_temp.ids as select
  pg_temp.sale('doc-test-open-0000001', 'delivery', false, 'cash_on_delivery') as open_id,
  pg_temp.sale('doc-test-paid-0000001', 'immediate', true, 'cash') as paid_id;
commit;
grant select on pg_temp.ids to public;
create function pg_temp.open_id() returns uuid language sql as $$ select open_id from pg_temp.ids $$;
create function pg_temp.paid_id() returns uuid language sql as $$ select paid_id from pg_temp.ids $$;
create function pg_temp.ver(p_id uuid) returns integer language sql as
$$ select version from public.orders where id = p_id $$;

-- ---------------------------------------------------------------------
-- Droits
-- ---------------------------------------------------------------------
begin;
select tests.login(:sup);
set local role authenticated;
select tests.assert_fails($$select public.order_document_issue(pg_temp.open_id(), 'preparation')$$,
  '42501', 'service client : émission refusée (lecture seule)');
commit;

begin;
select tests.login(:cat);
set local role authenticated;
select tests.assert_fails($$select public.order_document_issue(pg_temp.open_id(), 'preparation')$$,
  '42501', 'catalogue : émission refusée');
commit;

begin;
set local role anon;
select tests.assert_fails($$select public.order_document_issue(pg_temp.open_id(), 'preparation')$$,
  '42501', 'visiteur : fonction non exécutable');
commit;

-- ---------------------------------------------------------------------
-- Émission, numérotation, idempotence, conditions
-- ---------------------------------------------------------------------
begin;
select tests.login(:op);
set local role authenticated;
create temp table r1 on commit drop as
  select public.order_document_issue(pg_temp.open_id(), 'preparation') as r;
select tests.assert((select (r ->> 'created')::boolean and r ->> 'number' ~ '^BP-\d{4}-\d{6}$'
                            and (r ->> 'version')::int = 1 from r1),
  'bon de préparation émis : numéro BP-AAAA-NNNNNN, version 1');
select tests.assert(
  (select (public.order_document_issue(pg_temp.open_id(), 'preparation') ->> 'number') = r ->> 'number'
   from r1),
  'émission répétée sans changement : même document (idempotence)');
select tests.assert(
  (select count(*) = 1 from public.order_documents where order_id = pg_temp.open_id()),
  'idempotence : un seul document enregistré');
select tests.assert(
  (select (public.order_document_issue(pg_temp.open_id(), 'delivery_note') ->> 'number') ~ '^BL-'),
  'bon de livraison émis pour une commande à livrer');
select tests.assert_fails($$select public.order_document_issue(pg_temp.open_id(), 'receipt')$$,
  'P0001', 'reçu refusé tant que le paiement n''est pas vérifié');
select tests.assert_fails($$select public.order_document_issue(pg_temp.paid_id(), 'delivery_note')$$,
  'P0001', 'remise au comptoir : pas de bon de livraison');
select tests.assert(
  (select (public.order_document_issue(pg_temp.paid_id(), 'receipt') ->> 'number') ~ '^RC-'),
  'reçu émis après paiement vérifié');
select tests.assert_fails($$select public.order_document_issue(pg_temp.open_id(), 'facture')$$,
  '22023', 'type inconnu (aucune facture) refusé');
commit;

-- Contenu figé
begin;
select tests.login(:op);
set local role authenticated;
select tests.assert(
  (select snapshot -> 'lines' -> 0 ->> 'sku' = 'TEST-DOC-001'
      and (snapshot -> 'lines' -> 0 ->> 'quantity')::int = 2
      and (snapshot ->> 'total_xof')::bigint = (select total_xof from public.orders where id = pg_temp.paid_id())
      and snapshot ->> 'issued_by' = '[TEST] Opérateur documents'
      and snapshot -> 'payment' ->> 'state' = 'paid'
      and snapshot -> 'payment' ->> 'verified_at' is not null
      and snapshot -> 'legal_identity' = 'null'::jsonb
      and is_demo
   from public.order_documents where order_id = pg_temp.paid_id() and kind = 'receipt'),
  'reçu : lignes, total, émetteur, paiement vérifié, identité légale absente, démo');
select tests.assert(
  (select count(*) = 3 from public.order_events
   where order_id in (pg_temp.open_id(), pg_temp.paid_id()) and axis = 'document'),
  'historique : un événement par document émis');
commit;

-- Numérotation : le compteur n'est pas consommé par une émission refusée.
begin;
select tests.login(:op);
set local role authenticated;
select tests.assert_fails($$select public.order_document_issue(pg_temp.open_id(), 'receipt')$$,
  'P0001', 'émission refusée (reçu non payé)');
commit;
select tests.assert(
  (select last_value = 1 from private.document_sequences
   where prefix = 'RC' and year = extract(year from (now() at time zone 'Africa/Dakar'))::int),
  'numérotation : aucun numéro consommé par un refus');

-- ---------------------------------------------------------------------
-- Versions : la commande change → nouvelle version qui remplace l'ancienne
-- ---------------------------------------------------------------------
begin;
select tests.login(:op);
set local role authenticated;
select public.order_transition(pg_temp.open_id(), 'fulfillment', 'preparing', pg_temp.ver(pg_temp.open_id()));
create temp table r2 on commit drop as
  select public.order_document_issue(pg_temp.open_id(), 'preparation') as r;
select tests.assert((select (r ->> 'created')::boolean and (r ->> 'version')::int = 2 from r2),
  'commande modifiée : nouvelle version 2');
select tests.assert(
  (select d2.supersedes_id = d1.id and d2.number <> d1.number and d2.snapshot ->> 'supersedes' = d1.number
   from public.order_documents d1 join public.order_documents d2
     on d2.order_id = d1.order_id and d2.kind = d1.kind and d2.version = 2
   where d1.order_id = pg_temp.open_id() and d1.kind = 'preparation' and d1.version = 1),
  'version 2 : nouveau numéro, remplace la version 1 (conservée)');
commit;

-- ---------------------------------------------------------------------
-- Annulation et immuabilité
-- ---------------------------------------------------------------------
create function pg_temp.receipt_id() returns uuid language sql as
$$ select id from public.order_documents where order_id = pg_temp.paid_id() and kind = 'receipt' $$;

begin;
select tests.login(:op);
set local role authenticated;
select tests.assert_fails($$select public.order_document_void(pg_temp.receipt_id(), '  ')$$,
  '22023', 'annulation sans motif refusée');
select public.order_document_void(pg_temp.receipt_id(), '[TEST] Erreur de saisie');
select tests.assert(
  (select voided_at is not null and void_reason = '[TEST] Erreur de saisie'
   from public.order_documents where id = pg_temp.receipt_id()),
  'annulation : motif conservé, document conservé');
select tests.assert_fails($$select public.order_document_void(pg_temp.receipt_id(), 'encore')$$,
  'P0001', 'double annulation refusée');
select tests.assert(
  (select (public.order_document_issue(pg_temp.paid_id(), 'receipt') ->> 'version')::int = 2),
  'nouveau reçu après annulation : version 2');
commit;

begin;
select tests.login(:op);
set local role authenticated;
select tests.assert_fails($$update public.order_documents set snapshot = '{}'::jsonb$$,
  '42501', 'modification directe refusée (équipe)');
select tests.assert_fails($$delete from public.order_documents$$,
  '42501', 'suppression directe refusée (équipe)');
select tests.assert_fails($$insert into public.order_documents (order_id, kind, number, version,
  order_version, snapshot, is_demo) values (pg_temp.open_id(), 'receipt', 'RC-2026-999999', 9, 1, '{}', true)$$,
  '42501', 'insertion directe refusée (faux reçu)');
commit;

begin;
set local role service_role;
select tests.assert_fails($$update public.order_documents set snapshot = '{}'::jsonb
  where id = pg_temp.receipt_id()$$, '42501', 'contenu figé même pour le serveur');
select tests.assert_fails($$update public.order_documents set void_reason = 'réécrit'
  where id = pg_temp.receipt_id()$$, '42501', 'annulation non réécrivable');
select tests.assert_fails($$delete from public.order_documents where id = pg_temp.receipt_id()$$,
  '42501', 'suppression refusée hors purge de démonstration');
commit;

-- ---------------------------------------------------------------------
-- Confidentialité
-- ---------------------------------------------------------------------
begin;
select tests.login(:sup);
set local role authenticated;
select tests.assert((select count(*) >= 4 from public.order_documents),
  'service client (orders.read) : documents consultables');
commit;

begin;
select tests.login(:cat);
set local role authenticated;
select tests.assert((select count(*) = 0 from public.order_documents),
  'catalogue : aucun document visible');
commit;

begin;
set local role anon;
select tests.assert_fails($$select count(*) from public.order_documents$$, '42501',
  'visiteur : table inaccessible');
commit;

select tests.assert(
  (select pg_get_expr(polqual, polrelid) like '%''document''%'
   from pg_policy where polrelid = 'public.order_events'::regclass and polname = 'order_events_read'),
  'historique : les événements « document » sont exclus de la vue client');

-- ---------------------------------------------------------------------
-- Purge de démonstration (annulée à la fin : n'affecte pas les autres fichiers)
-- ---------------------------------------------------------------------
select tests.assert(
  (select prosrc like '%delete from public.order_documents where order_id in%'
   from pg_proc where oid = 'private.purge_demo_data()'::regprocedure),
  'purge de démonstration : supprime les documents des commandes fictives');

begin;
set local role service_role;
select set_config('cis.demo_purge', 'on', true);
delete from public.order_documents where is_demo;
select tests.assert((select count(*) = 0 from public.order_documents where is_demo),
  'purge (drapeau actif) : documents fictifs supprimables');
rollback;
