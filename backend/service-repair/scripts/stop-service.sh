#!/usr/bin/env bash
# Stop and remove the stack started by run-service.sh. Keeps the shared PostgreSQL of infrastructure.
# Needs no config.yml.
# Usage: scripts/stop-service.sh
set -euo pipefail

if ! docker info >/dev/null 2>&1; then
  echo "[stop-service] Docker is not running." >&2
  exit 1
fi

echo "==> Stopping service-repair"
docker compose -p service-repair down --remove-orphans
