#!/usr/bin/env bash
# Start a Microcks mock of Repair Service in the background, built from the examples in openapi-v1.yaml.
# Needs no database and no Java build; runs next to run-service.sh (own compose project and port).
# Run it again after editing the spec to reload the mock.
# Usage: scripts/run-mock.sh           Stop: scripts/stop-mock.sh
set -euo pipefail

SERVICE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
. "$SERVICE_DIR/scripts/lib/load-config.sh"
load_config "$SERVICE_DIR/config.yml"
COMPOSE=(docker compose -f "$SERVICE_DIR/compose.mock.yaml")

if ! docker info >/dev/null 2>&1; then
  echo "[run-mock] Docker is not running." >&2
  exit 1
fi

echo "==> Starting Microcks (repair-mock)"
if ! "${COMPOSE[@]}" up -d --wait repair-mock; then
  echo "[run-mock] repair-mock failed to become healthy. Last logs:" >&2
  "${COMPOSE[@]}" logs --tail 100 repair-mock >&2
  exit 1
fi

echo "==> Bundling openapi-v1.yaml"
if ! "${COMPOSE[@]}" run --rm -T repair-mock-bundle; then
  echo "[run-mock] Bundling openapi-v1.yaml failed." >&2
  exit 1
fi

echo "==> Importing into Microcks"
if ! service="$("${COMPOSE[@]}" run --rm -T repair-mock-import)"; then
  echo "[run-mock] Import failed: $service" >&2
  exit 1
fi

# "Repair Service API:1.0.0" -> /rest/Repair+Service+API/1.0.0
name="${service%:*}"
base="http://localhost:${REPAIR_MOCK_PORT}/rest/${name// /+}/${service##*:}"
echo
echo "Repair Service mock is up: $base"
echo "  Try    : curl $base/repair-records/9001"
echo "  Errors : ids ending in the HTTP status (9404, 1404, 9409, ...); see x-microcks-operation in openapi-v1.yaml"
echo "  UI     : http://localhost:${REPAIR_MOCK_PORT}"
echo "  Stop   : scripts/stop-mock.sh"
