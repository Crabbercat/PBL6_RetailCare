#!/usr/bin/env bash
# Start Repair Service in an isolated stack, run mvn verify + Postman API tests, then tear everything down.
# Uses its own compose project (service-repair-test), a random host port and a temporary PostgreSQL
# (repair-test-db) instead of the shared one, so it does not touch a stack started by run-service.sh.
# Exit code is non-zero when any step fails.
# Usage: scripts/run-tests.sh
set -uo pipefail

SERVICE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
. "$SERVICE_DIR/scripts/lib/load-config.sh"
load_config "$SERVICE_DIR/config.yml"
# Point service-repair and repair-verify at repair-test-db instead of the shared database.
export COMPOSE_PROJECT_NAME=service-repair-test REPAIR_SERVICE_PORT=0 \
  REPAIR_DB_HOST=repair-test-db REPAIR_DB_PORT=5432 \
  REPAIR_DB_NAME="${REPAIR_TEST_DB_NAME:?set in config.yml}" \
  REPAIR_DB_USER="${REPAIR_TEST_DB_USER:?set in config.yml}" \
  REPAIR_DB_PASSWORD="${REPAIR_TEST_DB_PASSWORD:?set in config.yml}"
COMPOSE=(docker compose -f "$SERVICE_DIR/compose.yaml" -f "$SERVICE_DIR/compose.test.yaml")

if ! docker info >/dev/null 2>&1; then
  echo "[run-tests] Docker is not running." >&2
  exit 1
fi
docker volume create service-repair-maven-repo >/dev/null

cleanup() {
  echo
  echo "==> Tearing down test stack"
  "${COMPOSE[@]}" down -v --remove-orphans >/dev/null 2>&1
}
trap cleanup EXIT

startup=FAIL verify=FAIL api=SKIP

echo "==> [1/3] Building and starting repair-test-db + service-repair"
if "${COMPOSE[@]}" up -d --build --wait repair-test-db service-repair; then
  startup=OK
else
  "${COMPOSE[@]}" logs --tail 100 service-repair
fi

echo "==> [2/3] mvn verify"
"${COMPOSE[@]}" run --rm -T repair-verify && verify=OK

if [ "$startup" = OK ]; then
  echo "==> [3/3] API tests (Postman collection-v1.json via newman)"
  if "${COMPOSE[@]}" run --rm -T repair-api-test; then
    api=OK
  else
    api=FAIL
    echo "--- service-repair logs (last 50 lines) ---"
    "${COMPOSE[@]}" logs --tail 50 service-repair
  fi
else
  echo "==> [3/3] API tests skipped: service did not start"
fi

echo
echo "==> Summary"
printf '  %-16s %s\n' "service startup" "$startup" "mvn verify" "$verify" "API tests" "$api"

[ "$startup" = OK ] && [ "$verify" = OK ] && [ "$api" = OK ]
