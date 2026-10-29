#!/usr/bin/env bash
# Lint the OpenAPI contract, start Repair Service in an isolated stack, run mvn verify + Postman API tests, then tear
# everything down.
# Uses its own compose project (service-repair-test) with a temporary PostgreSQL (repair-test-db) and no host
# port, so it never touches the shared database and runs next to the infrastructure stack.
# Exit code is non-zero when any step fails.
# Usage: scripts/run-tests.sh
set -uo pipefail

SERVICE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE=(docker compose -f "$SERVICE_DIR/compose.test.yaml")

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

lint=FAIL startup=FAIL verify=FAIL api=SKIP

echo "==> [1/4] Contract lint (openapi-v1.yaml via redocly)"
"${COMPOSE[@]}" run --rm -T repair-contract-lint && lint=OK

echo "==> [2/4] Building and starting repair-test-db + service-repair"
if "${COMPOSE[@]}" up -d --build --wait repair-test-db service-repair; then
  startup=OK
else
  "${COMPOSE[@]}" logs --tail 100 service-repair
fi

echo "==> [3/4] mvn verify"
"${COMPOSE[@]}" run --rm -T repair-verify && verify=OK

if [ "$startup" = OK ]; then
  echo "==> [4/4] API tests (Postman collection-v1.json via newman)"
  if "${COMPOSE[@]}" run --rm -T repair-api-test; then
    api=OK
  else
    api=FAIL
    echo "--- service-repair logs (last 50 lines) ---"
    "${COMPOSE[@]}" logs --tail 50 service-repair
  fi
else
  echo "==> [4/4] API tests skipped: service did not start"
fi

echo
echo "==> Summary"
printf '  %-16s %s\n' "contract lint" "$lint" "service startup" "$startup" "mvn verify" "$verify" "API tests" "$api"

[ "$lint" = OK ] && [ "$startup" = OK ] && [ "$verify" = OK ] && [ "$api" = OK ]
