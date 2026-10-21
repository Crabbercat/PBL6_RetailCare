#!/usr/bin/env zsh
# Check that the mock started by run-mock.zsh answers: runs the happy paths of
# src/test/resources/postman/collection-v1-mock.json (newman) against it. Starts nothing itself.
# Exit code is non-zero when the mock is not running or a request fails.
# Usage: scripts/test-mock.zsh
emulate -L zsh
setopt err_exit pipe_fail

SERVICE_DIR="${0:A:h:h}"
. "$SERVICE_DIR/scripts/lib/load-config.sh"
load_config "$SERVICE_DIR/config.yml"
COMPOSE=(docker compose -f "$SERVICE_DIR/compose.mock.yaml")

if ! docker info >/dev/null 2>&1; then
  print -u2 "[test-mock] Docker is not running."
  exit 1
fi
if [[ -z "$($COMPOSE ps -q --status running repair-mock)" ]]; then
  print -u2 "[test-mock] The mock is not running. Start it with: scripts/run-mock.zsh"
  exit 1
fi

print "==> Mock API tests (Postman collection-v1-mock.json via newman)"
if ! $COMPOSE run --rm -T repair-mock-api-test; then
  print -u2 "[test-mock] Mock API tests failed. If the spec changed, reload the mock with: scripts/run-mock.zsh"
  exit 1
fi
