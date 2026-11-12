# Backend Services

This folder contains independent Spring Boot services organized by business domain boundaries. Each service targets Java 25 LTS.

- `api-gateway`: API gateway and edge concerns.
- `identity-service`: Identity, authentication, authorization, and customer domain.
- `sales-service`: Sales and order domain.
- `inventory-service`: Product and inventory domain.
- `service-repair`: Repair, warranty, and repair payment domain.

## Run the complete backend with Docker

From the repository root:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
docker compose -f infrastructure/docker-compose.yml up --build -d
```

The common stack exposes Nginx `8080`, Gateway `8100`, Identity `8101`,
Inventory `8102`, Sales `8103`, and Repair `8104`. PostgreSQL host ports are
`5432` (Repair), `5433` (Identity), `5434` (Inventory), and `5435` (Sales).
Schema SQL files are applied only when the corresponding database volumes are
created for the first time.

Swagger UI is available at:

- Inventory: `http://localhost:8102/swagger-ui/index.html`
- Repair: `http://localhost:8104/swagger-ui/index.html`

The generated OpenAPI documents are available at `/v3/api-docs` on each
service.

## Run one service and its dependencies

From the repository root:

```powershell
docker compose -f infrastructure/docker-compose.yml up --build -d inventory-service
```

To stop the centralized stack without removing database volumes:

```powershell
docker compose -f infrastructure/docker-compose.yml down
```
