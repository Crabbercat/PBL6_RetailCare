#!/usr/bin/env bash
# Stop and remove the mock started by run-mock.sh, including its bundled-spec volume. Needs no config.yml.
# Usage: scripts/stop-mock.sh
set -euo pipefail

if ! docker info >/dev/null 2>&1; then
  echo "[stop-mock] Docker is not running." >&2
  exit 1
fi

echo "==> Stopping service-repair-mock"
docker compose -p service-repair-mock down -v --remove-orphans
