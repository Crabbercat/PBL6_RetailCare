#!/usr/bin/env zsh
# Start a Microcks mock of Repair Service in the background, built from the examples in openapi-v1.yaml.
# Needs no database and no Java build; runs next to run-service.zsh (own compose project and port).
# Run it again after editing the spec to reload the mock.
# Usage: scripts/run-mock.zsh          Stop: scripts/stop-mock.zsh
emulate -L zsh
setopt err_exit pipe_fail

SERVICE_DIR="${0:A:h:h}"
. "$SERVICE_DIR/scripts/lib/load-config.sh"
load_config "$SERVICE_DIR/config.yml"
COMPOSE=(docker compose -f "$SERVICE_DIR/compose.mock.yaml")

if ! docker info >/dev/null 2>&1; then
  print -u2 "[run-mock] Docker is not running."
  exit 1
fi

print "==> Starting Microcks (repair-mock)"
if ! $COMPOSE up -d --wait repair-mock; then
  print -u2 "[run-mock] repair-mock failed to become healthy. Last logs:"
  $COMPOSE logs --tail 100 repair-mock >&2
  exit 1
fi

print "==> Bundling openapi-v1.yaml"
if ! $COMPOSE run --rm -T repair-mock-bundle; then
  print -u2 "[run-mock] Bundling openapi-v1.yaml failed."
  exit 1
fi

print "==> Importing into Microcks"
if ! service="$($COMPOSE run --rm -T repair-mock-import)"; then
  print -u2 "[run-mock] Import failed: $service"
  exit 1
fi

# "Repair Service API:1.0.0" -> /rest/Repair+Service+API/1.0.0
name="${service%:*}"
base="http://localhost:${REPAIR_MOCK_PORT}/rest/${name// /+}/${service##*:}"
print
print "Repair Service mock is up: $base"
print "  Try    : curl $base/repair-records/9001"
print "  Errors : ids ending in the HTTP status (9404, 1404, 9409, ...); see x-microcks-operation in openapi-v1.yaml"
print "  UI     : http://localhost:${REPAIR_MOCK_PORT}"
print "  Stop   : scripts/stop-mock.zsh"
