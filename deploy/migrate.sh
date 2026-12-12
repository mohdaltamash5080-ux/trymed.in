#!/usr/bin/env bash
# Applies db/migrations/*.sql once each, in order, and records them. Optional: LOAD_SEED=1 also loads the fictional demo catalogue.
set -euo pipefail
cd "$(dirname "$0")/.."
DC="docker compose -f deploy/docker-compose.yml --env-file deploy/.env"
psql() { $DC exec -T db psql -U trymed -d trymed -v ON_ERROR_STOP=1 "$@"; }
psql -c "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
for f in db/migrations/*.sql; do
  n=$(basename "$f")
  if [ "$(psql -tAc "SELECT 1 FROM schema_migrations WHERE name='$n'")" = "1" ]; then echo "skip $n"; continue; fi
  echo "apply $n"; psql -1 < "$f"; psql -c "INSERT INTO schema_migrations (name) VALUES ('$n')"
done
if [ "${LOAD_SEED:-0}" = "1" ]; then echo "loading fictional demo catalogue"; psql < db/seeds/001_demo_data.sql; fi
