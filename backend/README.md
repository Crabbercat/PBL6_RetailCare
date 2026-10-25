# Backend Services

This folder contains independent Spring Boot services organized by business domain boundaries. Each service targets Java 21.

- `api-gateway`: API gateway and edge concerns.
- `identity-service`: Identity, authentication, authorization, and customer domain.
- `sales-service`: Sales and order domain.
- `inventory-service`: Product and inventory domain.
- `service-repair`: Repair, warranty, and repair payment domain.

## Run the complete backend with Docker

From the repository root:

```powershell
docker compose -f infrastructure/docker-compose.yml up --build -d
```

The common stack exposes Identity `8081`, Inventory `8082`, Gateway `8083`,
Sales `8084`, and Repair `20052`. PostgreSQL ports are `5432` (Repair/shared),
`5433` (Identity), `5434` (Inventory), and `5435` (Sales). Schema SQL files
are applied when the corresponding database volumes are created for the first
time.

Swagger UI is available at:

- Inventory: `http://localhost:8082/swagger-ui/index.html`
- Repair: `http://localhost:20052/swagger-ui/index.html`

The generated OpenAPI documents are available at `/v3/api-docs` on each
service.

## Run Identity Service with Docker

From the repository root:

```powershell
docker compose -f backend/identity-service/compose.yaml up --build -d
```

The stack exposes Identity Service at `http://localhost:8081` and PostgreSQL at
`localhost:5433`. The schema and seed scripts are applied automatically when the
PostgreSQL volume is created for the first time.

To stop the stack:

```powershell
docker compose -f backend/identity-service/compose.yaml down
```
