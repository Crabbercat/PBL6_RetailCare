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

- Backend: Java 21 + Spring Boot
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

- Java 21
- Maven 3.9+
- Node.js 20+
- npm 10+
- Flutter SDK 3.4+
- Docker & Docker Compose

### Start infrastructure dependencies

```bash
cd infrastructure
docker compose up -d
```

### Backend services

Each backend domain is an independent Spring Boot project under `backend/`. The identity service generates its REST interfaces and models from [`backend/identity-service/src/main/resources/openapi/api.yaml`](./backend/identity-service/src/main/resources/openapi/api.yaml). The Sales API contract is maintained in [`docs/api/openapi/sales-service.yaml`](./docs/api/openapi/sales-service.yaml); the Sales service exposes its live generated API description through Springdoc.
The local defaults are Gateway on port `8081`, Identity on `8082`, Inventory on `8083`, Sales on `8084`, and Repair on `8085`; configure each service's own database and port when deploying them to separate hosts.

Example:

```bash
cd backend/identity-service
mvn spring-boot:run
```

### Frontend web

```bash
cd frontend/web
npm install
Copy-Item .env.example .env
npm run dev
```

During local development, the frontend calls Sales and Inventory directly from
the browser; the API Gateway is not used yet. Set `VITE_SALES_API_URL` and
`VITE_INVENTORY_API_URL` in `frontend/web/.env` to the backend origin URLs
(defaults: `http://localhost:8084` and `http://localhost:8083`). The backends
allow local Vite origins for this development setup. The web shop reads
categories, products, variants, prices, and stock from Inventory Service. The
admin page uses the implemented
Sales endpoints to list/create/update/delete customers and list/create/update
orders; order creation includes one line item. Sales APIs for payments, product
units, and warranties are available to other clients, but are not exposed as
generic CRUD screens because the backend does not provide those list/update/
delete operations.

This direct-to-backend setup is for local testing. Before deploying a static
frontend, configure the API Gateway or a hosting reverse proxy and update the
frontend API base URLs. Do not rely on development CORS settings in production.
The current Vite configuration does not proxy API requests.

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
