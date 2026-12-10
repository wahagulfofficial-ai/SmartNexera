#!/usr/bin/env bash
# Applies every migration to a throw-away local Postgres database and runs
# the SQL tests. Usage: supabase/tests/run.sh   (needs psql + a local server)
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${TEST_DB:-smartnexera_test}"
export PGOPTIONS="-c client_min_messages=warning"
PSQL="psql -X -v ON_ERROR_STOP=1 -q"
dropdb --if-exists "$DB" && createdb "$DB"
$PSQL -d "$DB" -c "create extension if not exists pgcrypto;" >/dev/null
$PSQL -d "$DB" -f supabase/tests/supabase-stub.sql
for f in supabase/migrations/*.sql; do
  echo "migrate: $f"
  $PSQL -d "$DB" -f "$f"
done
for t in supabase/tests/*.test.sql; do
  echo "test: $t"
  $PSQL -d "$DB" -f "$t"
done
echo "All database tests passed."
