#!/usr/bin/env zsh
# Stop and remove the mock started by run-mock.zsh, including its bundled-spec volume. Needs no config.yml.
# Usage: scripts/stop-mock.zsh
emulate -L zsh
setopt err_exit pipe_fail

if ! docker info >/dev/null 2>&1; then
  print -u2 "[stop-mock] Docker is not running."
  exit 1
fi

print "==> Stopping service-repair-mock"
docker compose -p service-repair-mock down -v --remove-orphans
