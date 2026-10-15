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

Each backend domain is an independent Spring Boot project under `backend/`. The identity service generates its REST interfaces and models from [`backend/identity-service/src/main/resources/openapi/api.yaml`](./backend/identity-service/src/main/resources/openapi/api.yaml).

Example:

```bash
cd backend/identity-service
mvn spring-boot:run
```

### Frontend web (scaffold)

```bash
cd frontend/web
npm install
npm run dev
```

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
