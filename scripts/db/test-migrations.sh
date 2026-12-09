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
"${RUN_AS[@]}" "$PG_BIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/pg.log" -w start >/dev/null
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
echo "Seed de démonstration :"
run "$WORK/supabase/seed.sql"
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
