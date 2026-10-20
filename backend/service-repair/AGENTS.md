# Repair Service: notes for agents

## Working rules

- **Scope:** change files only inside `backend/service-repair/`. Never edit `infrastructure/`, `docs/` or other
  services, even when a README there suggests it. If something outside needs to change (e.g. the spec docx,
  `infrastructure/docker-compose.yml`), point it out and leave it to the user.
- **Git:** never run `git commit` (or push) unless explicitly asked. Commit messages use conventional prefixes
  (`feat:`, `fix:`, `docs:`, `test:`, `chore:`, `refactor:`).
- **Dependencies:** add a Maven dependency only in the change that first needs it. If the build compiles and runs,
  nothing is missing; `mvn dependency:analyze` warnings about libraries pulled in by Spring Boot starters are expected.
- **Source of truth:** `docs/services/repair-service/DetailedSpecification.docx`. Exception: the idempotency table
  is `repair_service_idempotency_keys` (the spec still says `idempotency_keys`).

## API contract

- `src/main/resources/openapi/v1/openapi-v1.yaml` is the generator input (`pom.xml` `inputSpec`). Request bodies
  are the *Commands* Orchestrator sends to Repair, responses are the *Results*.
- Every body/response is a `$ref` to one file in `components/schemas/payloads/` (Commands) or
  `components/schemas/results/` (Results). File names must be unique across both folders: they become the generated
  class names. Per-endpoint JSON examples stay inline in `openapi-v1.yaml`.
- Keep `src/test/resources/postman/collection-v1.json` in sync with the contract.

## Database

- Runtime uses the **shared** PostgreSQL (`retailcare`) of `infrastructure/docker-compose.yml`, reached through its
  network (`compose.dev.yaml`). Other services own tables in the same database.
- Schema changes go through Flyway in `src/main/resources/db/migration`. Never edit an applied migration; add
  `V<n>__<description>.sql`. Flyway history is `repair_service_flyway_history` (not the default table).
- New tables, indexes and constraints must not clash with other services' names in the shared schema.

## Local stack and configuration

- All settings live in `config.yml` (flat `KEY: value`, one per line, no quotes, no inline comments). A variable set
  in the shell overrides it. Compose files have no defaults: a missing variable is an error, not a silent fallback.
- `compose.yaml` = service only, always combined with exactly one overlay:
  `compose.dev.yaml` (`scripts/run-service.*`) or `compose.test.yaml` (`scripts/run-tests.*`).
- Run through the scripts, not raw `docker compose` (the scripts load `config.yml`). Stop/inspect a running stack
  with `docker compose -p service-repair down|logs`, which needs no config.
- Every script exists in four variants (`.sh`, `.zsh`, `.ps1`, `.cmd`); change all of them together. Keep script
  messages ASCII. Line endings are fixed by `.gitattributes` (LF for sh/zsh, CRLF for cmd/ps1).

## Tests must use the `test` profile

Annotate every Spring test that loads the application context (`@SpringBootTest`, `@DataJdbcTest`, ...) with
`@ActiveProfiles("test")`.

Without it the test falls back to the datasource in `src/main/resources/application.yml`, which is the **shared**
PostgreSQL (`retailcare`) of `infrastructure/docker-compose.yml`, and test data ends up there. With it,
`src/test/resources/application-test.yml` points the datasource at `repair-test-db`:

- inside `scripts/run-tests.*` the test stack provides `repair-test-db` (and its `SPRING_DATASOURCE_*` variables
  take precedence);
- outside it the host does not resolve and the test fails instead of writing to the shared database.
