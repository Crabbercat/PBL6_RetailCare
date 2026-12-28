# RetailCare Docker infrastructure

## Architecture

`infrastructure/docker-compose.yml` is the canonical local stack. The API Gateway
routes browser and client traffic to the four domain services. Nginx is an
optional outer reverse proxy on host port `8080`; it forwards requests to the
Gateway and exposes `/healthz`.

All containers join `retailcare-network`. Services use Docker DNS names rather
than host-published ports for internal calls.

## Services, databases, and ports

| Component | Compose service | Container port | Default host port | Database |
|---|---|---:|---:|---|
| Nginx | `nginx` | 80 | 8080 | — |
| API Gateway | `api-gateway` | 8083 | 8100 | — |
| Identity | `identity-service` | 8081 | 8101 | `identity-db` / `retailcare` |
| Inventory | `inventory-service` | 8082 | 8102 | `inventory-db` / `inventory` |
| Sales | `sales-service` | 8084 | 8103 | `sales-db` / `sales` |
| Repair | `service-repair` | 20052 | 8104 | `postgres` / `retailcare` |
| Repair PostgreSQL | `postgres` | 5432 | 5432 | `retailcare` |
| Identity PostgreSQL | `identity-db` | 5432 | 5433 | `retailcare` |
| Inventory PostgreSQL | `inventory-db` | 5432 | 5434 | `inventory` |
| Sales PostgreSQL | `sales-db` | 5432 | 5435 | `sales` |

PostgreSQL instances remain separate to preserve the existing data and database
ownership. Their named volumes explicitly retain the prior `retailcare_*`
volume names. Do not remove these volumes as part of routine startup or
shutdown. Database names and ports intentionally reflect the existing
deployment rather than renaming/migrating data to the illustrative names in
`infrastructure/AGENTS.md`.

## Configuration

Copy the root environment template before overriding local values:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

`.env` is ignored by Git. The template's credentials are for local development
only; replace them for any shared or production environment.

| Variables | Purpose |
|---|---|
| `*_DB_NAME`, `*_DB_USERNAME`, `*_DB_PASSWORD` | Database initialization and the matching service connection |
| `*_DB_URL` | JDBC URL as seen from the Compose network |
| `POSTGRES_HOST_PORT`, `*_DB_HOST_PORT` | Host ports published by PostgreSQL |
| `API_GATEWAY_PORT`, `*_SERVICE_PORT`, `NGINX_PORT` | Host ports published by application containers |
| `STORAGE_LOCATION` | API Gateway's storage path inside the container |

`SERVER_PORT` and the `*_SERVICE_URL` values are set by Compose for the
containers. Do not point container JDBC URLs or service URLs at `localhost`.

## Start, inspect, and stop

Run commands from the repository root:

```powershell
docker compose -f infrastructure\docker-compose.yml up -d --build
docker compose -f infrastructure\docker-compose.yml ps
docker compose -f infrastructure\docker-compose.yml logs -f
docker compose -f infrastructure\docker-compose.yml logs -f inventory-service
docker compose -f infrastructure\docker-compose.yml restart identity-service
docker compose -f infrastructure\docker-compose.yml restart inventory-service
docker compose -f infrastructure\docker-compose.yml restart sales-service
docker compose -f infrastructure\docker-compose.yml restart service-repair
docker compose -f infrastructure\docker-compose.yml down
```

`down` preserves named database volumes. Do not use `down -v` unless you
explicitly intend to permanently delete the local databases. To build or start
one service with its dependencies, add its Compose service name to `up`, for
example:

```powershell
docker compose -f infrastructure\docker-compose.yml up -d --build inventory-service
```

## API Gateway routes

The Gateway is available at `http://localhost:8100`; Nginx provides the
alternative entry point at `http://localhost:8080`.

| External path | Upstream path |
|---|---|
| `/api/v1/identity/**` | Identity service; routes to `/api/v1/**` or `/auth/**` |
| `/api/v1/inventory/**` | Inventory service; inventory-row and transaction paths map under `/api/v1/inventory`, while `/warehouses/**` maps to `/api/v1/warehouses` |
| `/api/v1/catalog/**` | Inventory service `/api/**` catalog resources |
| `/api/v1/procurement/**` | Inventory service `/api/**` procurement resources |
| `/api/v1/sales/**` | Sales service `/api/**` resources |
| `/api/v1/repair/**` | Repair service `/api/repair-service/v1/**` |
| `/storage/**` | Read-only image files from `infrastructure/storage/` |

Product images are stored outside the web app's public assets. Docker mounts
`infrastructure/storage/` into the Gateway read-only, which serves files at
the same `/storage/...` paths stored in `product_variants.image_url`. For local
Gateway runs outside Docker, the default storage location is
`../../infrastructure/storage` relative to the Gateway working directory.

Legacy `/api/{identity,inventory,catalog,procurement,sales,repair}/**` paths
remain available for existing clients. The Gateway forwards request headers,
including `Authorization`, applies connection/read timeouts, and returns
`503 Service Unavailable` when an upstream cannot be reached.

## Health checks and troubleshooting

Container health checks are exposed by each service's `/actuator/health` and
Nginx's `/healthz`. Check them and the service logs with:

```powershell
docker compose -f infrastructure\docker-compose.yml ps
Invoke-WebRequest http://localhost:8080/healthz
Invoke-WebRequest http://localhost:8100/actuator/health
docker compose -f infrastructure\docker-compose.yml logs --tail 200 api-gateway
```

- A service waiting on its database usually indicates a failed/unhealthy
  PostgreSQL container or incorrect `*_DB_URL` / credentials.
- `Bind for ... failed` means a host port is occupied; change the corresponding
  host-port variable in `.env`.
- Initialization SQL under `docker-entrypoint-initdb.d` only runs on a new
  database volume. Existing volumes are preserved and are not reseeded by
  Compose. Apply later schema changes through the service's migration process.
- A Gateway `503` indicates an unavailable upstream; check that service's
  health and logs before restarting it.
- If an image build fails, inspect the service-specific Maven output with
  `docker compose -f infrastructure\docker-compose.yml build <service>`.

## Seed data

Identity and Inventory schema/seed scripts are mounted into their PostgreSQL
containers and run only when their volumes are first initialized. Sales schema
is initialized on a new volume; the existing Sales seed file is mounted for
manual use and is not automatically applied. Repair schema is managed by its
Flyway migrations. A retained volume is never automatically reset or seeded.
