#!/usr/bin/env bash
# Applique toutes les migrations Supabase + seed sur un PostgreSQL éphémère,
# puis exécute les tests d'intégration SQL (RLS, intégrité, stocks, concurrence).
# Prérequis : binaires PostgreSQL (initdb, pg_ctl, psql). Aucune donnée persistée.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PG_BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
[ -x "$PG_BIN/initdb" ] || { echo "PostgreSQL introuvable (définir PG_BIN)"; exit 1; }

WORK="$(mktemp -d)"
PORT="${PG_TEST_PORT:-54329}"
RUN_AS=()
if [ "$(id -u)" = "0" ]; then
  # PostgreSQL refuse de tourner en root : on délègue à l'utilisateur système postgres.
  chown -R postgres "$WORK"
  RUN_AS=(runuser -u postgres --)
fi

cleanup() {
  "${RUN_AS[@]}" "$PG_BIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

"${RUN_AS[@]}" "$PG_BIN/initdb" -D "$WORK/data" -U postgres --auth=trust -E UTF8 --locale=C.UTF-8 >/dev/null
"${RUN_AS[@]}" "$PG_BIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=127.0.0.1" -l "$WORK/pg.log" -w start >/dev/null
echo "PostgreSQL $("$PG_BIN/postgres" --version | awk '{print $3}') démarré (éphémère)."

PSQL=("${RUN_AS[@]}" "$PG_BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)

run() {
  local file="$1"
  printf '  %-60s' "$(basename "$file")"
  if out=$("${PSQL[@]}" -f "$file" 2>&1); then
    echo "OK $(grep -c 'NOTICE:  ok -' <<<"$out" | sed 's/^0$//;s/$/ assertions/;s/^ assertions$//')"
  else
    echo "ÉCHEC"; echo "$out" | grep -vE '^NOTICE:  ok -' | tail -20; exit 1
  fi
}

# Les fichiers sont lisibles par l'utilisateur postgres via une copie.
cp -r "$ROOT/supabase" "$ROOT/tests/db" "$WORK/"
[ "$(id -u)" = "0" ] && chown -R postgres "$WORK/supabase" "$WORK/db"

echo "Stub Supabase :"
run "$WORK/db/00_supabase_stub.sql"
run "$WORK/db/01_helpers.sql"
echo "Migrations :"
for migration in "$WORK"/supabase/migrations/*.sql; do run "$migration"; done
echo "Seed et jeux de données (catalogue observé + opérations [DÉMO]) :"
run "$WORK/supabase/seed.sql"
for seed in "$WORK"/supabase/seeds/*.sql; do run "$seed"; done
echo "Fixtures de test :"
run "$WORK/db/02_fixtures.sql"
echo "Tests d'intégration :"
for test in "$WORK"/db/[1-9]*.test.sql; do run "$test"; done

echo "Test de concurrence (anti-survente) :"
VARIANT=$("${PSQL[@]}" -tA -c "
  insert into public.products (slug, name) values ('concurrence-test', 'Concurrence (test)');
  insert into public.product_variants (product_id, sku, price_xof)
    select id, 'TEST-CONC-001', 1000 from public.products where slug = 'concurrence-test' returning id;" | head -1)
"${PSQL[@]}" -c "insert into public.inventory_levels (variant_id, on_hand) values ('$VARIANT', 10)" >/dev/null
for i in $(seq 1 25); do
  ("${PSQL[@]}" -tA -c "set role service_role; select private.reserve_stock('$VARIANT', 1);" > "$WORK/res.$i" 2>&1) &
done
wait
SUCCESS=$(cat "$WORK"/res.* | grep -c '^t$' || true)
RESERVED=$("${PSQL[@]}" -tA -c "select reserved from public.inventory_levels where variant_id = '$VARIANT'")
echo "  25 réservations concurrentes sur un stock de 10 : $SUCCESS acceptées, réservé = $RESERVED"
[ "$SUCCESS" = "10" ] && [ "$RESERVED" = "10" ] || { echo "ÉCHEC : survente possible"; exit 1; }

echo "Toutes les vérifications de base de données ont réussi."

echo "Moteur de commande — confirmations concurrentes :"
VAR2=$("${PSQL[@]}" -tA -c "
  insert into public.products (slug, name, status, published_at, is_demo) values ('concurrence-moteur', '[TEST] Concurrence moteur', 'active', now(), true);
  insert into public.product_variants (product_id, sku, price_xof)
    select id, 'TEST-CONC-002', 1000 from public.products where slug = 'concurrence-moteur' returning id;" | head -1)
"${PSQL[@]}" -c "insert into public.inventory_levels (variant_id, on_hand, is_demo) values ('$VAR2', 10, true)" >/dev/null
PAYLOAD="{\"lines\":[{\"variant_id\":\"$VAR2\",\"quantity\":1}],\"contact\":{\"name\":\"[DÉMO] Concurrence\",\"phone\":\"+221770000098\"}}"
ORDERS=()
for i in $(seq 1 25); do
  ORDERS+=("$("${PSQL[@]}" -tA -c "select private.place_order('$PAYLOAD'::jsonb, 'conc-order-$(printf '%012d' "$i")', repeat('a', 64), true) ->> 'order_id'")")
done
rm -f "$WORK"/conf.*
for i in "${!ORDERS[@]}"; do
  ("${PSQL[@]}" -tA -c "select set_config('request.jwt.claims', '{\"role\":\"service_role\"}', false); set role service_role;
     select public.order_transition('${ORDERS[$i]}', 'commercial', 'confirmed', 1) ->> 'commercial';" > "$WORK/conf.$i" 2>&1) &
done
wait
CONFIRMED=$(cat "$WORK"/conf.* | grep -c '^confirmed$' || true)
REFUSED=$(cat "$WORK"/conf.* | grep -c 'stock insuffisant' || true)
LEVEL=$("${PSQL[@]}" -tA -c "select on_hand || '/' || reserved || '/' || available from public.inventory_levels where variant_id = '$VAR2'")
echo "  25 confirmations concurrentes sur un stock de 10 : $CONFIRMED confirmées, $REFUSED refusées, stock $LEVEL (physique/réservé/disponible)"
[ "$CONFIRMED" = "10" ] && [ "$REFUSED" = "15" ] && [ "$LEVEL" = "10/10/0" ] || { echo "ÉCHEC : survente ou réservation incohérente"; cat "$WORK"/conf.* | sort | uniq -c; exit 1; }

echo "Moteur de commande — même commande envoyée 10 fois en parallèle (double clic / réseau) :"
rm -f "$WORK"/dup.*
for i in $(seq 1 10); do
  ("${PSQL[@]}" -tA -c "select private.place_order('$PAYLOAD'::jsonb, 'conc-double-clic-000001', repeat('b', 64), true) ->> 'order_id'" > "$WORK/dup.$i" 2>&1) &
done
wait
DISTINCT=$(cat "$WORK"/dup.* | grep -E '^[0-9a-f-]{36}$' | sort -u | wc -l)
ERRORS=$(cat "$WORK"/dup.* | grep -vcE '^[0-9a-f-]{36}$' || true)
COUNT=$("${PSQL[@]}" -tA -c "select count(*) from public.orders where idempotency_key = 'conc-double-clic-000001'")
echo "  commandes créées : $COUNT ; identifiants distincts renvoyés : $DISTINCT ; réponses en erreur : $ERRORS"
[ "$COUNT" = "1" ] && [ "$DISTINCT" = "1" ] && [ "$ERRORS" = "0" ] || { echo "ÉCHEC : doublon ou rejeu en erreur"; cat "$WORK"/dup.*; exit 1; }
echo "Toutes les vérifications du moteur de commande ont réussi."

echo "Intégration TypeScript ↔ PostgreSQL (rôle app_server, RLS) :"
# Les tests d'intégrité ont purgé les données fictives : on les recharge (zones, stocks).
run "$WORK/supabase/seeds/20_demo_operations.sql"
"${PSQL[@]}" -f "$ROOT/scripts/db/dev-fixtures.sql" >/dev/null
chmod 755 "$WORK"
TEST_DATABASE_URL="postgres://app_server@127.0.0.1:$PORT/postgres" \
  pnpm --dir "$ROOT" exec vitest run --project integration
