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
- Keep `src/test/resources/postman/collection-v1.json` in sync with the contract. Together with the generated
  interfaces it is the contract check of the real service (every response is validated against its schema).

## Database

- Runtime uses the **shared** PostgreSQL (`retailcare`, service `postgres`) of `infrastructure/docker-compose.yml`.
  Other services own tables in the same database.
- Schema changes go through Flyway in `src/main/resources/db/migration`. Never edit an applied migration; add
  `V<n>__<description>.sql`. Flyway history is `repair_service_flyway_history` (not the default table).
- New tables, indexes and constraints must not clash with other services' names in the shared schema.

## Local stacks

- Environment variables follow the other services: compose files use `${REPAIR_*:-default}` (overridable from the
  shell or a `.env` file, no config file of our own), the container gets `SERVER_PORT` / `DB_URL` / `DB_USERNAME`
  / `DB_PASSWORD`, and `application.yml` reads them as `${DB_URL:<localhost default>}`. Variables:
  `REPAIR_SERVICE_PORT` (20052), `REPAIR_DB_NAME` / `REPAIR_DB_USER` / `REPAIR_DB_PASSWORD` (retailcare, must match
  the shared postgres).
- The service listens on 20052 inside the container too (`Dockerfile` `SERVER_PORT`), like the other services
  (`8081:8081`, ...).
- The real service has no compose file here: it is declared directly as `service-repair` in
  `infrastructure/docker-compose.yml`, next to the other services and the shared `postgres`, and starts and stops
  with that stack. When its build, ports or variables change, that block changes too (point it out to the user).
- `compose.test.yaml` (`scripts/run-tests.*`, project `service-repair-test`) is standalone: it builds `service-repair`
  from the same Dockerfile, publishes no host port and uses the temporary `repair-test-db` (same values as
  `application-test.yml`).
- `scripts/run-tests.*` removes its own stack when it ends (also on Ctrl+C). Inspect it while it runs with
  `docker compose -p service-repair-test logs`.
- Every script exists in two variants: `.sh` (bash, macOS and Linux; must run on the bash 3.2 that macOS ships, so
  no bash 4+ features such as `declare -A` or `mapfile`) and `.ps1` (Windows); change both together. No `.zsh`
  variant: zsh users run the `.sh` script, its shebang calls bash. No `.cmd` scripts: batch cannot clean up on
  Ctrl+C. Keep script messages ASCII. Line endings are fixed by `.gitattributes` (LF for sh, CRLF for ps1).

## Tests must use the `test` profile

Annotate every Spring test that loads the application context (`@SpringBootTest`, `@DataJdbcTest`, ...) with
`@ActiveProfiles("test")`.

Without it the test falls back to the datasource in `src/main/resources/application.yml`, which is the **shared**
PostgreSQL (`retailcare`) of `infrastructure/docker-compose.yml`, and test data ends up there. With it,
`src/test/resources/application-test.yml` points the datasource at `repair-test-db`:

- inside `scripts/run-tests.*` the test stack provides `repair-test-db` (its `DB_*` variables point at the same
  database);
- outside it the host does not resolve and the test fails instead of writing to the shared database.
