#!/usr/bin/env zsh
# Build and start Repair Service in the background on the shared PostgreSQL of infrastructure/docker-compose.yml,
# using the settings in config.yml.
# Usage: scripts/run-service.zsh       Stop: docker compose -p service-repair down
emulate -L zsh
setopt err_exit pipe_fail

SERVICE_DIR="${0:A:h:h}"
. "$SERVICE_DIR/scripts/lib/load-config.sh"
load_config "$SERVICE_DIR/config.yml"
COMPOSE=(docker compose -f "$SERVICE_DIR/compose.yaml" -f "$SERVICE_DIR/compose.dev.yaml")

if ! docker info >/dev/null 2>&1; then
  print -u2 "[run-service] Docker is not running."
  exit 1
fi
# Probe the shared PostgreSQL from inside its network; a leftover network alone does not mean it is running.
if ! docker run --rm --network "$REPAIR_SHARED_DB_NETWORK" postgres:16-alpine \
    pg_isready -q -t 5 -h "$REPAIR_DB_HOST" -p "$REPAIR_DB_PORT" >/dev/null 2>&1; then
  print -u2 "[run-service] Shared PostgreSQL $REPAIR_DB_HOST:$REPAIR_DB_PORT on network '$REPAIR_SHARED_DB_NETWORK' is not reachable."
  print -u2 "              Start it with: docker compose -f infrastructure/docker-compose.yml up -d postgres"
  exit 1
fi

print "==> Building and starting service-repair"
if ! $COMPOSE up -d --build --wait service-repair; then
  print -u2 "[run-service] service-repair failed to become healthy. Last logs:"
  $COMPOSE logs --tail 100 service-repair >&2
  exit 1
fi

port="$($COMPOSE port service-repair 8080)"
print
print "Repair Service is up: http://localhost:${port##*:}/api/repair-service/v1"
print "  Health : http://localhost:${port##*:}/actuator/health"
print "  DB     : ${REPAIR_DB_HOST}:${REPAIR_DB_PORT}/${REPAIR_DB_NAME} on network ${REPAIR_SHARED_DB_NETWORK} (shared)"
print "  Logs   : docker compose -p service-repair logs -f service-repair"
print "  Stop   : docker compose -p service-repair down"
