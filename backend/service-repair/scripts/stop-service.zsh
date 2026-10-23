#!/usr/bin/env zsh
# Stop and remove the stack started by run-service.zsh. Keeps the shared PostgreSQL of infrastructure.
# Needs no config.yml.
# Usage: scripts/stop-service.zsh
emulate -L zsh
setopt err_exit pipe_fail

if ! docker info >/dev/null 2>&1; then
  print -u2 "[stop-service] Docker is not running."
  exit 1
fi

print "==> Stopping service-repair"
docker compose -p service-repair down --remove-orphans
