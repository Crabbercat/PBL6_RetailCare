
# Infrastructure and Domain Service Standardization Specification

## 1. Overview

### 1.1 Objective

Standardize the infrastructure, configuration, database connections, port allocation, Docker deployment, API Gateway routing, and OpenAPI contracts for all existing domain services.

The objective is to establish a consistent infrastructure foundation before implementing cross-domain business workflows and advanced service integration.

### 1.2 Services in Scope

All four domain services must be treated equally as independent services:

1. **Identity Service**

   - User management
   - Role and permission management
   - Authentication-related data
   - Notifications, if included in the existing domain implementation
2. **Inventory Service**

   - Product and inventory management
   - Product variants and related inventory data
3. **Sales Service**

   - Sales-related data
   - Orders and sales management
4. **Repair Service**

   - Repair requests and repair records
   - Repair status management
   - Diagnosis and repair completion
   - Repair history and related repair data

Infrastructure components:

- API Gateway
- PostgreSQL
- Nginx
- RabbitMQ, if included in the existing architecture

### 1.3 Scope and Restrictions

This task focuses on infrastructure and service standardization.

**Included:**

- Environment variable standardization.
- Database connection standardization.
- Port allocation.
- Dockerfiles and Docker Compose.
- API Gateway routing.
- Nginx and RabbitMQ configuration.
- OpenAPI contract validation and organization.
- Infrastructure documentation.
- Build and deployment verification.

**Excluded:**

- Implementing new cross-domain business workflows.
- Introducing new business logic.
- Adding unrelated business endpoints.
- Rewriting existing service architectures.
- Changing database schemas without a demonstrated infrastructure requirement.
- Implementing frontend applications.

Existing CRUD APIs and business logic must remain functional.

---

## 2. Initial Repository Inspection

Before modifying any files, inspect the entire repository.

Identify the following:

### 2.1 Service Structure

For each domain service:

- Actual source code directory.
- Maven configuration (`pom.xml`).
- Spring Boot version and Java version.
- Application entry point.
- Application port.
- Existing `application.yml` or `application.properties`.
- Database configuration.
- Existing Dockerfile, if any.
- Existing health-check endpoint.
- Existing controllers and DTOs.

Inspect all four services:

- Identity Service
- Inventory Service
- Sales Service
- Repair Service

### 2.2 Infrastructure Structure

Inspect:

- Existing Dockerfiles.
- Existing Docker Compose files.
- PostgreSQL containers and database configurations.
- Docker networks and volumes.
- API Gateway implementation.
- Nginx configuration.
- RabbitMQ configuration.
- Existing environment files.
- Existing deployment scripts.

### 2.3 OpenAPI Contracts

Locate the existing `openapi.yaml` files for all four services.

Compare each contract against its actual implementation.

Do not assume that the expected directory structure, service name, port, or route prefix matches the current repository.

### 2.4 Inspection Report

Before implementation, produce a short report containing:

- Current service architecture.
- Current database mapping.
- Current port allocation.
- Existing infrastructure components.
- Existing Docker configuration.
- Existing OpenAPI contract locations.
- Configuration conflicts and inconsistencies.
- Proposed changes.

Do not modify working configurations before understanding their purpose.

---

## 3. Database Configuration Standardization

### 3.1 Database Ownership

Each domain must retain its own independent database.

| Domain Service    | Database Name |
| ----------------- | ------------- |
| Identity Service  | identity_db   |
| Inventory Service | inventory_db  |
| Sales Service     | sales_db      |
| Repair Service    | repair_db     |

Requirements:

- Each service must connect only to its designated database.
- Services must not directly access another domain's database.
- Do not merge domain tables into a shared database schema.
- Preserve existing database schemas and data.
- Do not introduce cross-domain database foreign keys.

### 3.2 PostgreSQL Deployment Strategy

Prefer a shared PostgreSQL instance hosting four independent databases unless the existing architecture requires separate PostgreSQL instances.

**Preferred configuration:**

- PostgreSQL host port: `5432`
- PostgreSQL container port: `5432`
- Four independent databases: `identity_db`, `inventory_db`, `sales_db`, `repair_db`.

A separate PostgreSQL instance using host port `5433` is allowed only if there is a clear existing requirement.

If Identity currently uses port `5433`:

1. Investigate why it uses this port.
2. Determine whether it is a second PostgreSQL instance or an incorrect configuration.
3. If it shares the primary PostgreSQL instance, change its connection to port `5432`.
4. If it requires a separate instance, explicitly declare that instance in Docker Compose and document its purpose.

Do not create additional PostgreSQL instances unnecessarily.

### 3.3 Environment Variables

All database connection configurations must use environment variables.

Standard variable names:

- `DB_URL`
- `DB_USERNAME`
- `DB_PASSWORD`

Since every service has its own database, use service-specific Compose variables to avoid configuration collisions.

Recommended variable mapping:

| Service   | Compose Environment Variables                                  |
| --------- | -------------------------------------------------------------- |
| Identity  | IDENTITY_DB_URL, IDENTITY_DB_USERNAME, IDENTITY_DB_PASSWORD    |
| Inventory | INVENTORY_DB_URL, INVENTORY_DB_USERNAME, INVENTORY_DB_PASSWORD |
| Sales     | SALES_DB_URL, SALES_DB_USERNAME, SALES_DB_PASSWORD             |
| Repair    | REPAIR_DB_URL, REPAIR_DB_USERNAME, REPAIR_DB_PASSWORD          |

Each Spring Boot application may continue using the standard internal names `DB_URL`, `DB_USERNAME`, and `DB_PASSWORD`.

Docker Compose should map service-specific host variables into the corresponding standard application variables.

Example:

```yaml
environment:
  DB_URL: ${IDENTITY_DB_URL}
  DB_USERNAME: ${IDENTITY_DB_USERNAME}
  DB_PASSWORD: ${IDENTITY_DB_PASSWORD}
```

Application configuration example:

```yaml
spring:
  datasource:
    url: ${DB_URL}
    username: ${DB_USERNAME}
    password: ${DB_PASSWORD}
```

Requirements:

- Remove hard-coded database URLs and credentials.
- Use `.env` for local deployment configuration.
- Provide `.env.example`.
- Never commit real credentials.
- Ensure all four services use the correct database.
- Do not use `localhost` as the database hostname inside Docker containers.
- Use the PostgreSQL Compose service name for internal connections.

### 3.4 Database Persistence

- Configure persistent volumes for PostgreSQL.
- Ensure database data survives container restarts.
- Do not automatically drop or recreate databases during normal startup.
- Do not execute destructive database reset scripts automatically.
- Preserve existing migration and seed mechanisms.

---

## 4. Port Allocation and Network Standardization

Establish a centralized port allocation table.

Use the following proposed allocation as the default. Inspect the existing repository and resolve conflicts before applying it.

### 4.1 Host Port Allocation

| Component                       | Host Port | Container Port |
| ------------------------------- | --------: | -------------: |
| PostgreSQL Primary              |      5432 |           5432 |
| PostgreSQL Secondary (optional) |      5433 |           5432 |
| API Gateway                     |      8100 |           8080 |
| Identity Service                |      8101 |           8080 |
| Inventory Service               |      8102 |           8080 |
| Sales Service                   |      8103 |           8080 |
| Repair Service                  |      8104 |           8080 |
| Nginx                           |      8080 |             80 |
| RabbitMQ AMQP                   |      5672 |           5672 |
| RabbitMQ Management             |     15672 |          15672 |

### 4.2 Port Allocation Requirements

- Assign a clear and unique host port to each exposed service.
- Do not allow Sales or any other service to conflict with Nginx on host port `8080`.
- Preserve existing internal application ports where practical.
- Distinguish host ports from container ports.
- Avoid exposing backend service ports unnecessarily.
- Only expose ports required for local development, administration, or external access.
- Document all port mappings.

The proposed host ports for backend services may be used for direct local debugging. In normal deployment, backend services should preferably be accessed through the API Gateway.

### 4.3 Docker Network

Create a shared internal Docker network.

All backend services and infrastructure components that need to communicate must join the appropriate network.

Use Docker service names for internal communication.

Examples:

```text
identity-service:8080
inventory-service:8080
sales-service:8080
repair-service:8080
postgres:5432
rabbitmq:5672
```

Do not use `localhost` to communicate between Docker containers.

---

## 5. Docker Infrastructure Organization

### 5.1 Target Directory Structure

Organize Docker and infrastructure configurations centrally.

Use the following as a target structure, adapting it to the repository's actual organization.

```text
project-root/
│
├── services/
│   ├── identity-service/
│   │   ├── Dockerfile
│   │   ├── .dockerignore
│   │   └── ...
│   │
│   ├── inventory-service/
│   │   ├── Dockerfile
│   │   ├── .dockerignore
│   │   └── ...
│   │
│   ├── sales-service/
│   │   ├── Dockerfile
│   │   ├── .dockerignore
│   │   └── ...
│   │
│   └── repair-service/
│       ├── Dockerfile
│       ├── .dockerignore
│       └── ...
│
├── api-gateway/
│   ├── Dockerfile
│   ├── .dockerignore
│   └── ...
│
├── infrastructure/
│   ├── docker/
│   │   ├── docker-compose.yml
│   │   ├── docker-compose.override.yml
│   │   ├── .env.example
│   │   │
│   │   ├── nginx/
│   │   │   ├── Dockerfile
│   │   │   └── nginx.conf
│   │   │
│   │   └── rabbitmq/
│   │       └── rabbitmq.conf
│   │
│   └── README.md
│
├── contracts/
│   ├── identity/
│   │   └── openapi.yaml
│   ├── inventory/
│   │   └── openapi.yaml
│   ├── sales/
│   │   └── openapi.yaml
│   └── repair/
│       └── openapi.yaml
│
└── README.md
```

Important:

- Do not move application source code solely to match this example.
- Preserve existing project conventions where practical.
- Keep Docker-related configuration centralized.
- Avoid duplicate Compose files and conflicting configurations.
- If contracts already exist within service directories, preserve their locations unless centralization provides a clear benefit.
- Update references and scripts if files are moved.

### 5.2 Dockerfiles

Create or update Dockerfiles for:

- Identity Service
- Inventory Service
- Sales Service
- Repair Service
- API Gateway

Requirements:

- Use Java runtime images compatible with the actual project JDK version.
- Prefer multi-stage builds for Maven-based services.
- Build the correct service artifact.
- Do not assume all services have identical Maven structures.
- Use `.dockerignore` to exclude unnecessary files.
- Do not copy local `.env` files or secrets into images.
- Avoid copying IDE metadata, `.git`, and unnecessary build artifacts.
- Run as a non-root user where practical.
- Configure the correct internal application port.
- Ensure the container starts successfully.
- Ensure logs are accessible through Docker.

The agent must inspect each service's Maven configuration before creating its Dockerfile.

### 5.3 Docker Compose

Create or update one centralized Compose configuration for the infrastructure.

It must include:

**Domain services:**

- Identity Service
- Inventory Service
- Sales Service
- Repair Service

**Infrastructure:**

- API Gateway
- PostgreSQL
- Nginx
- RabbitMQ, if applicable

Requirements:

1. Define the required Docker networks.
2. Define PostgreSQL persistent volumes.
3. Configure the four independent databases.
4. Inject service-specific database variables.
5. Configure health checks where appropriate.
6. Use `depends_on` with health conditions when supported and necessary.
7. Configure restart policies appropriately.
8. Ensure service-to-service communication uses Docker DNS.
9. Avoid unnecessary host port exposure.
10. Support independent service builds and restarts.
11. Preserve database data after normal shutdown.
12. Do not automatically execute destructive database reset or seed operations.

Support the following commands:

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f
docker compose logs -f repair-service
docker compose restart identity-service
docker compose restart inventory-service
docker compose restart sales-service
docker compose restart repair-service
docker compose down
```

Normal shutdown must not delete database volumes.

Do not use `docker compose down -v` as a standard cleanup operation.

### 5.4 Optional Compose Profiles

Use Compose profiles or separate Compose files if optional infrastructure components should be started independently.

Examples:

- Development environment.
- Full infrastructure environment.
- Optional RabbitMQ environment.
- Optional Nginx reverse proxy environment.

Do not create unnecessary deployment complexity.

---

## 6. API Gateway Configuration

### 6.1 Objective

Configure the existing API Gateway as the centralized entry point for all four domain services.

Do not implement business logic inside the Gateway.

### 6.2 Routing Requirements

Configure routes for all existing services:

| External Route           | Target Service                    |
| ------------------------ | --------------------------------- |
| `/api/v1/identity/**`  | `http://identity-service:8080`  |
| `/api/v1/inventory/**` | `http://inventory-service:8080` |
| `/api/v1/sales/**`     | `http://sales-service:8080`     |
| `/api/v1/repair/**`    | `http://repair-service:8080`    |

These prefixes are proposed routing examples.

The agent must inspect actual controller mappings and OpenAPI contracts before configuring paths or rewriting prefixes.

Requirements:

- Assign the API Gateway a fixed host port.
- Use Docker service names for upstream services.
- Preserve existing HTTP methods and API paths.
- Configure path rewriting only when required.
- Forward authorization headers.
- Forward relevant request headers.
- Configure appropriate connection and response timeouts.
- Handle unavailable upstream services.
- Avoid duplicating domain validation and business logic.
- Preserve existing Gateway implementation and framework.

### 6.3 Gateway Verification

Verify at least one existing endpoint from each service through the Gateway.

The Gateway must successfully route requests to:

- Identity Service.
- Inventory Service.
- Sales Service.
- Repair Service.

Verify that upstream failures are handled without crashing the Gateway.

---

## 7. Nginx Configuration

If Nginx is included in the existing architecture, standardize its configuration.

Requirements:

- Assign a dedicated host port.
- Avoid conflicts with backend services and API Gateway.
- Use Docker service names for upstream destinations.
- Configure proxy headers correctly.
- Configure reasonable timeouts.
- Document its responsibility in the architecture.

Determine whether Nginx:

1. Acts as a reverse proxy in front of the API Gateway; or
2. Performs another explicitly defined infrastructure role.

Avoid implementing duplicate routing responsibilities between Nginx and API Gateway.

If Nginx is not currently required, do not introduce it solely to satisfy the example directory structure.

---

## 8. RabbitMQ Configuration

If RabbitMQ is already part of the architecture or is an established infrastructure requirement, include it in Docker Compose.

Requirements:

- Configure a dedicated RabbitMQ service.
- Use environment variables for credentials.
- Configure persistent storage where required.
- Configure health checks.
- Expose AMQP on the appropriate port.
- Expose the management interface only when needed.
- Keep communication within the Docker network when possible.
- Document the connection configuration.

Do not introduce new event-driven business workflows as part of this task.

This stage only standardizes RabbitMQ infrastructure and its configuration.

---

## 9. Environment and Configuration Management

### 9.1 Required Files

Create or update:

- `.env.example`
- `.gitignore`
- Docker Compose files
- Service application configurations
- Infrastructure README

### 9.2 Environment Variable Organization

Use a consistent variable naming convention.

Illustrative example:

```dotenv
# PostgreSQL
POSTGRES_PORT=5432
POSTGRES_USER=postgres
POSTGRES_PASSWORD=change_me

# Identity Database
IDENTITY_DB_URL=jdbc:postgresql://postgres:5432/identity_db
IDENTITY_DB_USERNAME=postgres
IDENTITY_DB_PASSWORD=change_me

# Inventory Database
INVENTORY_DB_URL=jdbc:postgresql://postgres:5432/inventory_db
INVENTORY_DB_USERNAME=postgres
INVENTORY_DB_PASSWORD=change_me

# Sales Database
SALES_DB_URL=jdbc:postgresql://postgres:5432/sales_db
SALES_DB_USERNAME=postgres
SALES_DB_PASSWORD=change_me

# Repair Database
REPAIR_DB_URL=jdbc:postgresql://postgres:5432/repair_db
REPAIR_DB_USERNAME=postgres
REPAIR_DB_PASSWORD=change_me

# Host Ports
API_GATEWAY_PORT=8100
IDENTITY_PORT=8101
INVENTORY_PORT=8102
SALES_PORT=8103
REPAIR_PORT=8104
NGINX_PORT=8080

# RabbitMQ
RABBITMQ_DEFAULT_USER=guest
RABBITMQ_DEFAULT_PASS=change_me
```

The example is illustrative. Adapt variable names to the actual service configurations.

Requirements:

- Never commit actual secrets.
- Ensure `.env` is ignored by Git.
- Ensure `.env.example` contains all required variable names.
- Do not store credentials in Dockerfiles.
- Do not hard-code database URLs in application code.
- Use service-specific variables to prevent database configuration collisions.
- Document the purpose of every required environment variable.

If local development requires different settings from Docker deployment, document both configurations.

---

## 10. OpenAPI Contract Standardization

Review and validate the existing OpenAPI contracts for all four domain services.

### 10.1 Services to Review

- Identity Service
- Inventory Service
- Sales Service
- Repair Service

### 10.2 Contract Validation

For each service:

- Verify the OpenAPI version.
- Verify document metadata.
- Verify server URLs and base paths.
- Organize endpoints using meaningful tags.
- Ensure paths match implemented controllers.
- Ensure HTTP methods are correct.
- Verify operation IDs are unique.
- Verify request schemas against actual DTOs.
- Verify response schemas against actual response structures.
- Verify path and query parameters.
- Verify required fields and validation constraints.
- Verify enums, formats, and data types.
- Define reusable schemas under `components/schemas`.
- Define reusable error responses.
- Verify authentication and security schemes.
- Remove obsolete and duplicate definitions.
- Ensure all schema references resolve correctly.

### 10.3 Repair Service Contract

Repair Service must receive the same level of contract validation and organization as the other domain services.

Review its existing repair-related APIs, including the implemented functionality for:

- Service request creation.
- Repair record management.
- Repair status transitions.
- Diagnosis.
- Customer repair decisions.
- Repair completion.
- Repair history, if implemented.
- Other existing repair operations.

The agent must inspect the actual controllers and existing contract before deciding whether an endpoint is missing.

Do not invent new endpoints or change existing repair workflow rules.

### 10.4 Contract-Implementation Consistency

The OpenAPI contract must accurately represent the existing implementation.

If discrepancies are found:

1. Record the discrepancy.
2. Determine whether the implementation or contract is incorrect.
3. Correct the appropriate side.
4. Verify compatibility with existing clients.
5. Run OpenAPI validation again.

If OpenAPI Generator is used:

- Preserve the existing generation configuration.
- Do not manually modify generated source files.
- Ensure the contract and generated code remain consistent.
- Document the generation command.

Each domain contract must remain independently maintainable.

---

## 11. Testing and Verification

### 11.1 Static Configuration Checks

Verify:

- No hard-coded database credentials remain.
- All database URLs are environment-driven.
- All services use their correct database.
- Host ports do not conflict.
- Docker Compose service names are correct.
- Docker network configuration is valid.
- Persistent volumes are configured.
- Dockerfiles reference the correct build contexts.
- All OpenAPI contracts are valid.

### 11.2 Docker Build Checks

Build all required services:

- Identity Service
- Inventory Service
- Sales Service
- Repair Service
- API Gateway

Verify that every Docker image builds successfully.

### 11.3 Runtime Checks

Start the infrastructure using Docker Compose.

Verify:

- PostgreSQL becomes healthy.
- All four databases are available.
- Identity connects to `identity_db`.
- Inventory connects to `inventory_db`.
- Sales connects to `sales_db`.
- Repair connects to `repair_db`.
- All four domain services start successfully.
- API Gateway starts successfully.
- Nginx starts successfully if included.
- RabbitMQ starts successfully if included.

### 11.4 API Routing Checks

Test existing endpoints through the API Gateway.

Verify:

- Identity routing.
- Inventory routing.
- Sales routing.
- Repair routing.

Also verify that direct service access works where direct access is intentionally exposed.

### 11.5 Persistence Checks

- Restart individual domain services.
- Restart PostgreSQL.
- Restart the Compose environment.
- Verify database data remains intact.
- Verify services reconnect successfully.

### 11.6 Regression Checks

- Existing CRUD APIs continue working.
- Existing database schemas remain unchanged unless a documented correction is required.
- Existing API request/response formats remain compatible.
- Existing business rules are preserved.
- Existing automated tests continue passing.

---

## 12. Acceptance Criteria

The task is complete only when the following criteria are satisfied.

### Database and Environment

- [ ] All four domain services use environment-driven database configurations.
- [ ] No database credentials are hard-coded.
- [ ] Identity database port `5433` is investigated and resolved.
- [ ] Identity has its own `identity_db`.
- [ ] Inventory has its own `inventory_db`.
- [ ] Sales has its own `sales_db`.
- [ ] Repair has its own `repair_db`.
- [ ] PostgreSQL persistence is configured.
- [ ] `.env.example` and `.gitignore` are updated.

### Port and Network

- [ ] All host ports are documented.
- [ ] No host port conflicts exist.
- [ ] Sales does not conflict with Nginx.
- [ ] Repair has a clearly allocated port.
- [ ] Docker internal communication uses service names.
- [ ] Unnecessary backend ports are not exposed.

### Docker

- [ ] Identity Dockerfile builds successfully.
- [ ] Inventory Dockerfile builds successfully.
- [ ] Sales Dockerfile builds successfully.
- [ ] Repair Dockerfile builds successfully.
- [ ] API Gateway Dockerfile builds successfully.
- [ ] Centralized Docker Compose configuration is available.
- [ ] All required services start successfully.
- [ ] Database volumes persist after restart.

### API Gateway and Infrastructure

- [ ] API Gateway has a fixed host port.
- [ ] Identity routing works.
- [ ] Inventory routing works.
- [ ] Sales routing works.
- [ ] Repair routing works.
- [ ] Nginx configuration is valid if included.
- [ ] RabbitMQ configuration is valid if included.

### OpenAPI

- [ ] Identity OpenAPI contract is validated.
- [ ] Inventory OpenAPI contract is validated.
- [ ] Sales OpenAPI contract is validated.
- [ ] Repair OpenAPI contract is validated.
- [ ] Contracts accurately reflect implemented controllers.
- [ ] All schema references resolve.
- [ ] No unintended API compatibility changes occur.

### Verification

- [ ] All required Docker images build.
- [ ] All four services connect to their respective databases.
- [ ] Gateway routing is verified for all four domains.
- [ ] Existing CRUD APIs remain functional.
- [ ] Existing automated tests pass or failures are documented.
- [ ] Infrastructure documentation is complete.

---

## 13. Deliverables

The agent must provide:

1. Updated Dockerfiles for all four domain services.
2. Updated API Gateway Dockerfile.
3. Centralized Docker Compose configuration.
4. Updated service database configurations.
5. `.env.example` and `.gitignore`.
6. PostgreSQL database and volume configuration.
7. API Gateway routing configuration.
8. Nginx configuration, if applicable.
9. RabbitMQ configuration, if applicable.
10. Validated OpenAPI contracts for all four services.
11. Infrastructure README.
12. Final implementation report.

### Infrastructure README must contain

- Architecture overview.
- Domain service overview.
- Database ownership and mapping.
- Host and container port allocation.
- Docker network overview.
- Environment variable documentation.
- Docker build and startup commands.
- Docker shutdown and restart commands.
- API Gateway routing table.
- Health-check instructions.
- Troubleshooting instructions.

### Final Implementation Report

The agent must summarize:

- Files created.
- Files modified.
- Files moved or removed, with reasons.
- Database configuration changes.
- Port allocation decisions.
- Docker architecture and service dependencies.
- API Gateway routes.
- OpenAPI discrepancies discovered and resolved.
- Build results.
- Runtime test results.
- Remaining issues and assumptions.

---

## 14. Implementation Constraints

The agent must follow these constraints throughout implementation:

1. Inspect the repository before modifying files.
2. Treat Identity, Inventory, Sales, and Repair as equally important independent domain services.
3. Preserve each domain's independent database ownership.
4. Do not introduce direct database access between domains.
5. Do not rewrite working business logic unnecessarily.
6. Do not introduce new business endpoints.
7. Do not implement cross-domain workflows in this task.
8. Do not introduce unnecessary infrastructure technologies.
9. Do not delete existing database volumes or data.
10. Do not commit secrets.
11. Do not claim that builds or tests pass without executing them.
12. Document unresolved assumptions rather than silently inventing solutions.
13. Make changes incrementally and keep the repository in a buildable state.

## 15. Expected Outcome

At the end of this task, the project must have four independently deployable domain services:

- Identity Service
- Inventory Service
- Sales Service
- Repair Service

Each service must have:

- Its own application configuration.
- Its own database.
- Its own Docker build configuration.
- A clearly documented service port.
- An independently maintained OpenAPI contract.
- Working CRUD functionality.

The project must also have a centralized infrastructure configuration containing:

- PostgreSQL.
- Docker networking and persistent volumes.
- API Gateway.
- Nginx, if required.
- RabbitMQ, if required.

All four services must be capable of running independently or together through Docker Compose.

The API Gateway must be able to route requests to all four services.

**The expected result is a standardized and maintainable infrastructure foundation, ready for the next development phase: implementing high-level business logic and cross-domain service integration.**
