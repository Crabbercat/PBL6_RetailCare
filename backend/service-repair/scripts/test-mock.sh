#!/usr/bin/env bash
# Check that the mock started by run-mock.sh answers: runs the happy paths of
# src/test/resources/postman/collection-v1-mock.json (newman) against it. Starts nothing itself.
# Exit code is non-zero when the mock is not running or a request fails.
# Usage: scripts/test-mock.sh
set -euo pipefail

SERVICE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
. "$SERVICE_DIR/scripts/lib/load-config.sh"
load_config "$SERVICE_DIR/config.yml"
COMPOSE=(docker compose -f "$SERVICE_DIR/compose.mock.yaml")

if ! docker info >/dev/null 2>&1; then
  echo "[test-mock] Docker is not running." >&2
  exit 1
fi
if [ -z "$("${COMPOSE[@]}" ps -q --status running repair-mock)" ]; then
  echo "[test-mock] The mock is not running. Start it with: scripts/run-mock.sh" >&2
  exit 1
fi

echo "==> Mock API tests (Postman collection-v1-mock.json via newman)"
if ! "${COMPOSE[@]}" run --rm -T repair-mock-api-test; then
  echo "[test-mock] Mock API tests failed. If the spec changed, reload the mock with: scripts/run-mock.sh" >&2
  exit 1
fi
