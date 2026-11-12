# Electronics Retail & Service Management Platform

## Project overview

RetailCare is a university PBL6 project to build a unified platform for electronics retail operations and repair/warranty services.

The repository contains the domain services, development workflow, and documentation structure. The identity service is implemented contract-first and serves as the reference backend integration pattern.

## Architecture overview

The system follows a domain-oriented SOA architecture. Each domain service is developed independently behind clear API contracts and integrated through defined interfaces.

## Repository structure

```text
.
├── backend/
│   ├── api-gateway/
│   ├── identity-service/
│   ├── sales-service/
│   ├── inventory-service/
│   └── service-repair/
├── frontend/
│   └── web/
├── mobile/
│   └── flutter/
├── infrastructure/
│   ├── docker/
│   ├── nginx/
│   └── docker-compose.yml
├── docs/
│   ├── requirements/
│   ├── architecture/
│   ├── api/
│   │   └── openapi/
│   ├── database/
│   ├── testing/
│   └── deployment/
├── .github/
│   ├── workflows/
│   ├── ISSUE_TEMPLATE/
│   └── pull_request_template.md
├── .gitignore
├── README.md
└── CONTRIBUTING.md
```

## Technology stack

- Backend: Java 25 LTS + Spring Boot
- Database: PostgreSQL
- Web frontend: React + TypeScript (Vite)
- Mobile: Flutter + Dart
- API style: REST
- API documentation: OpenAPI / Swagger (`docs/api/openapi/`)
- Containerization: Docker / Docker Compose
- Version control: Git / GitHub

## Domain ownership

- Member 1: Project Manager + Integration Lead + Identity/Authentication/Customer domain
- Member 2: Product + Inventory + Sales/Retail domain
- Member 3: Repair + Warranty + Repair Payment domain
- Member 4: Flutter Mobile + Business Analysis + Integration support

## Local development setup

### Prerequisites

- Java 25 LTS
- Maven 3.9+
- Node.js 20+
- npm 10+
- Flutter SDK 3.4+
- Docker & Docker Compose

### Start the complete local stack

The canonical deployment is [`infrastructure/docker-compose.yml`](./infrastructure/docker-compose.yml).
It includes PostgreSQL, all four domain services, the API Gateway, and Nginx.
Default host ports are Nginx `8080`, Gateway `8100`, Identity `8101`, Inventory
`8102`, Sales `8103`, and Repair `8104`.

```bash
if [ ! -f .env ]; then cp .env.example .env; fi
docker compose -f infrastructure/docker-compose.yml up -d --build
```

The Docker configuration and database/route details are documented in
[`infrastructure/docker/README.md`](./infrastructure/docker/README.md). The
separate PostgreSQL instances and named volumes are retained to preserve
existing local data.

### Backend services

Each backend domain is an independent Spring Boot project under `backend/`. The identity service generates its REST interfaces and models from [`backend/identity-service/src/main/resources/openapi/api.yaml`](./backend/identity-service/src/main/resources/openapi/api.yaml). The Sales API contract is maintained in [`docs/api/openapi/sales-service.yaml`](./docs/api/openapi/sales-service.yaml); the Sales service exposes its live generated API description through Springdoc.
The host ports when running the full stack are Identity `8101`, Inventory
`8102`, Sales `8103`, Repair `8104`, and Gateway `8100`. Direct service ports
are intended for local development; applications should normally use the
Gateway.

Example:

```bash
cd backend/identity-service
mvn spring-boot:run
```

### Frontend web

```bash
cd frontend/web
npm install
if [ ! -f .env ]; then cp .env.example .env; fi
npm run dev
```

During local development, the frontend calls the API Gateway at
`http://localhost:8100` by default. Set `VITE_API_GATEWAY_URL` in
`frontend/web/.env` to override it. The web shop reads
categories, products, variants, prices, and stock from Inventory Service. The
admin page uses the implemented
Sales endpoints to list/create/update/delete customers and list/create/update
orders; order creation includes one line item. Sales APIs for payments, product
units, and warranties are available to other clients, but are not exposed as
generic CRUD screens because the backend does not provide those list/update/
delete operations.

Nginx is available at `http://localhost:8080` as an alternative reverse proxy
to the Gateway. Do not rely on development CORS settings in production. The
current Vite configuration does not proxy API requests.

Promotions, reviews, and newsletter subscriptions do not have backend APIs in
this repository. The home page therefore uses local informational copy and does
not send requests for those unsupported features. `npm run db:init` remains an
optional local database initializer for the Sales schema; it is not an API
server and is not required when the backend database has already been prepared.

### Mobile app (scaffold)

```bash
cd mobile/flutter
flutter pub get
flutter run
```

## Git workflow

Use short-lived feature branches:

- `feature/<feature-name>` for implementation work.
- Keep commits scoped to a single issue.

## Pull request workflow

1. Open PR from `feature/<feature-name>`.
2. Complete PR template.
3. Request review.
4. Pass CI checks.
5. Merge to `develop/integration`.
6. Run integration testing.
7. Promote stable changes to `main`.

## Documentation structure

- `docs/requirements/`: business and functional requirements
- `docs/architecture/`: domain boundaries and architecture views
- `docs/api/`: API standards and service contracts
- `docs/api/openapi/`: OpenAPI specifications by service
- `docs/database/`: schema and migration documentation
- `docs/testing/`: test strategy and test plans
- `docs/deployment/`: deployment and runtime topology notes
