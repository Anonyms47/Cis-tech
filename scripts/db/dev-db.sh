#!/usr/bin/env bash
# Base PostgreSQL locale PERSISTANTE pour le développement (D-027).
#   pnpm db:dev start   — crée (si besoin) puis démarre la base, applique migrations + seeds
#   pnpm db:dev stop    — arrête la base
#   pnpm db:dev reset   — supprime et recrée la base (données de démonstration réinitialisées)
#   pnpm db:dev status  — état et URL de connexion
#   pnpm db:dev psql    — console SQL (superutilisateur local)
# Écoute uniquement sur 127.0.0.1 ; authentification « trust » réservée à cet usage local.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PG_BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
[ -x "$PG_BIN/initdb" ] || { echo "PostgreSQL introuvable (définir PG_BIN)"; exit 1; }
DIR="${CIS_DEV_DB_DIR:-$ROOT/.local/db}"
PORT="${CIS_DEV_DB_PORT:-54330}"
DB=cistech
RUN_AS=()
if [ "$(id -u)" = "0" ]; then RUN_AS=(runuser -u postgres --); fi
PSQL=("${RUN_AS[@]}" "$PG_BIN/psql" -h 127.0.0.1 -p "$PORT" -U postgres -v ON_ERROR_STOP=1 -q -X)

running() { "${RUN_AS[@]}" "$PG_BIN/pg_ctl" -D "$DIR/data" status >/dev/null 2>&1; }

apply() {
  local label="$1" file="$2"
  printf '  %-58s' "$label"
  if out=$("${PSQL[@]}" -d "$DB" -f "$file" 2>&1); then echo "OK"; else echo "ÉCHEC"; echo "$out" | tail -15; exit 1; fi
}

provision() {
  local stage="$DIR/sql"
  rm -rf "$stage"; mkdir -p "$stage"
  cp -r "$ROOT/supabase/migrations" "$ROOT/supabase/seeds" "$ROOT/supabase/seed.sql" "$stage/"
  cp "$ROOT/tests/db/00_supabase_stub.sql" "$ROOT/scripts/db/dev-fixtures.sql" "$stage/"
  [ "$(id -u)" = "0" ] && chown -R postgres "$stage"
  "${PSQL[@]}" -d postgres -c "create database $DB" >/dev/null
  echo "Stub Supabase, migrations, seeds :"
  apply "00_supabase_stub.sql" "$stage/00_supabase_stub.sql"
  for f in "$stage"/migrations/*.sql; do apply "$(basename "$f")" "$f"; done
  apply "seed.sql" "$stage/seed.sql"
  for f in "$stage"/seeds/*.sql; do apply "seeds/$(basename "$f")" "$f"; done
  apply "dev-fixtures.sql (comptes d'équipe fictifs)" "$stage/dev-fixtures.sql"
  rm -rf "$stage"
}

start() {
  mkdir -p "$DIR"
  [ "$(id -u)" = "0" ] && chown postgres "$DIR"
  local fresh=false
  if [ ! -f "$DIR/data/PG_VERSION" ]; then
    "${RUN_AS[@]}" "$PG_BIN/initdb" -D "$DIR/data" -U postgres --auth=trust -E UTF8 --locale=C.UTF-8 >/dev/null
    fresh=true
  fi
  if ! running; then
    "${RUN_AS[@]}" "$PG_BIN/pg_ctl" -D "$DIR/data" -l "$DIR/postgres.log" -w \
      -o "-p $PORT -c listen_addresses=127.0.0.1 -k /tmp" start >/dev/null
  fi
  if $fresh || ! "${PSQL[@]}" -d postgres -tA -c "select 1 from pg_database where datname = '$DB'" | grep -q 1; then
    provision
  fi
  status
}

stop() { running && "${RUN_AS[@]}" "$PG_BIN/pg_ctl" -D "$DIR/data" -m fast stop >/dev/null; echo "Base arrêtée."; }

reset() {
  # Les rôles sont globaux au cluster : on recrée le cluster entier (données locales jetables).
  if running; then "${RUN_AS[@]}" "$PG_BIN/pg_ctl" -D "$DIR/data" -m fast stop >/dev/null; fi
  rm -rf "$DIR/data"
  start
}

status() {
  if running; then
    echo "Base de développement active : DATABASE_URL=postgres://app_server@127.0.0.1:$PORT/$DB"
    "${PSQL[@]}" -d "$DB" -tA -c "select '  ' || count(*) || ' produits, ' || (select count(*) from public.product_variants) || ' variantes, ' || (select count(*) from public.orders) || ' commandes' from public.products" 2>/dev/null || true
  else
    echo "Base de développement arrêtée."
  fi
}

case "${1:-status}" in
  start) start ;; stop) stop ;; reset) reset ;; status) status ;;
  psql) shift; exec "${PSQL[@]}" -d "$DB" "$@" ;;
  *) echo "Usage : pnpm db:dev start|stop|reset|status|psql"; exit 2 ;;
esac
