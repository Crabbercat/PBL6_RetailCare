#!/usr/bin/env bash
# Drop the Repair Service tables and its Flyway history from the shared PostgreSQL of infrastructure/docker-compose.yml,
# so that the next start of service-repair recreates the schema from the migrations. Tables of other services in the
# same database are not touched. Stops service-repair first; postgres must be running.
# Usage: scripts/reset-db.sh [--yes]
set -euo pipefail

SERVICE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE=(docker compose -f "$SERVICE_DIR/../../infrastructure/docker-compose.yml")
DB_NAME="${REPAIR_DB_NAME:-retailcare}"
DB_USER="${REPAIR_DB_USER:-retailcare}"
TABLES="repair_history, repair_records, service_request_items, service_requests, repair_service_idempotency_keys, repair_service_flyway_history"

if [ -z "$("${COMPOSE[@]}" ps -q --status running postgres 2>/dev/null)" ]; then
  echo "[reset-db] postgres of infrastructure/docker-compose.yml is not running." >&2
  echo "[reset-db] Start it with: docker compose -f infrastructure/docker-compose.yml up -d postgres" >&2
  exit 1
fi

if [ "${1:-}" != "--yes" ]; then
  echo "Tables to drop from database '$DB_NAME': $TABLES"
  printf 'All Repair Service data will be lost. Continue? [y/N] '
  read -r answer
  case "$answer" in
    y|Y|yes) ;;
    *) echo "Aborted."; exit 1 ;;
  esac
fi

echo "==> Stopping service-repair"
"${COMPOSE[@]}" stop service-repair >/dev/null 2>&1 || true

echo "==> Dropping the Repair Service tables"
"${COMPOSE[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME" -c "DROP TABLE IF EXISTS $TABLES"

echo "Done. Start the service again to recreate the schema:"
echo "  docker compose -f infrastructure/docker-compose.yml up -d service-repair"
