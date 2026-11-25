# Repair Service: notes for agents

## Working rules

- **Scope:** change files only inside `backend/service-repair/`. Never edit `infrastructure/`, `docs/` or other
  services, even when a README there suggests it. If something outside needs to change (e.g. the spec docx,
  `infrastructure/docker-compose.yml`), point it out and leave it to the user.
- **Git:** never run `git commit` (or push) unless explicitly asked. Commit messages use conventional prefixes
  (`feat:`, `fix:`, `docs:`, `test:`, `chore:`, `refactor:`).
- **Dependencies:** add a Maven dependency only in the change that first needs it. If the build compiles and runs,
  nothing is missing; `mvn dependency:analyze` warnings about libraries pulled in by Spring Boot starters are expected.
- **Source of truth:** `docs/services/repair-service/DetailedSpecification.docx`. Exceptions:
  - the idempotency table is `repair_service_idempotency_keys` (the spec still says `idempotency_keys`);
  - write requests carry the key in the `Idempotency-Key` header (issue #16), not in an `idempotency_key` field of
    the Command (spec 6.4).
  - the caller's identity comes from the `X-RetailCare-User-Id` / `X-RetailCare-Role-Id` headers the API Gateway
    sets after verifying the token (prerequisite P1 of `docs/chatbot/detailed-spec.md`), not from `created_by` /
    `updated_by` / `customer_id` of the Command, which are deprecated and ignored. Services take a `common.Caller`
    built in the controller; role ids 1-3 act as Technician, 4 as Customer. Never read identity from the body again.
  - customer_id is the Sales customer, not the user_id (the spec's 5.5 says otherwise; the data does not). A
    Customer's ownership is `Caller.requireOwnerOf`, which asks Sales (`common.SalesCustomerAccounts`,
    `SALES_SERVICE_URL`, default `http://sales-service:8084`). Tests replace it with a fixed `CustomerAccounts`;
    the test stack runs a WireMock stub of Sales (`src/test/resources/wiremock`).

## API contract

- `src/main/resources/openapi/v1/openapi-v1.yaml` is the generator input (`pom.xml` `inputSpec`). Request bodies
  are the *Commands* Orchestrator sends to Repair, responses are the *Results*.
- Every body/response is a `$ref` to one file in `components/schemas/payloads/` (Commands) or
  `components/schemas/results/` (Results). File names must be unique across both folders: they become the generated
  class names. Shared parameters are files in `components/parameters/` (e.g. `IdempotencyKey.yaml`, used by every
  write operation). Per-endpoint JSON examples stay inline in `openapi-v1.yaml`.
- Keep `src/test/resources/postman/collection-v1.json` in sync with the contract. Together with the generated
  interfaces it is the contract check of the real service (every response is validated against its schema).
- Generated code: `com.retailcare.repair.api` (interfaces, base path `/api/repair-service/v1` from `servers.url`)
  and `com.retailcare.repair.api.model` (Commands / Results / `ErrorResult`). Controllers only implement the
  interfaces; never copy mappings, validation or DTOs by hand.
- Changing the contract, in this order:
  1. Edit `openapi-v1.yaml` (and its schema files) first.
  2. Build: the generated code changes, and the compiler points at the code to update (a new endpoint is an
     unimplemented interface method, a new Result field fails the MapStruct mapper).
  3. Update the services and tests for what the compiler cannot see: new Command fields, new error cases, new rules.
  4. Update `collection-v1.json`: its collection-level schemas are a hand-written copy of the Results.
  5. Run `scripts/run-tests.sh`. Every integration-test call is validated against `openapi-v1.yaml`
     (`IntegrationTest`), and `ApiContractIT` calls every endpoint, so add new endpoints there.
- Swagger UI (`/swagger-ui.html`) shows `openapi-v1.yaml` itself, served at `/v1/openapi-v1.yaml`;
  `/v3/api-docs` is the document springdoc derives from the code.

## Code

- Package by feature: `servicerequest/`, `repairrecord/`, `idempotency/`, `common/` (errors). Each feature has its
  entity, Spring Data JPA repository, MapStruct mapper (entity -> Result), service and controller.
- Prefer what the libraries already do over hand-written code: JPA cascades and `@Lock(PESSIMISTIC_WRITE)`
  (`SELECT ... FOR UPDATE`), `@EntityGraph` against N+1, MapStruct for mapping (`unmappedTargetPolicy=ERROR`),
  Lombok on entities, Bean Validation from the generated models.
- Errors: throw `ApiException` (`validation`, `notFound`, `forbidden`, `invalidTransition`, ...);
  `GlobalExceptionHandler` renders every error, including Spring MVC ones, as `ErrorResult` (400 becomes 422).
- Write commands run in one `@Transactional` service method through `IdempotencyService.execute(...)`, and check
  in the order of the specification: 422, 404, 403, 409. Status changes go through `RepairRecordService.transition`,
  which checks `RepairStatus.canMoveTo` on the locked record and appends the `repair_history` row.
- Logging: Logbook logs every request / response, Micrometer Tracing puts the trace id (`traceparent` from the
  caller) in every line. Never log tokens.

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
  `REPAIR_SERVICE_PORT` (8085), `REPAIR_DB_NAME` / `REPAIR_DB_USER` / `REPAIR_DB_PASSWORD` (retailcare, must match
  the shared postgres).
- The service listens on 8085 inside the container too (`Dockerfile` `SERVER_PORT`), like the other services
  (`8081:8081`, ...).
- The real service has no compose file here: it is declared directly as `service-repair` in
  `infrastructure/docker-compose.yml`, next to the other services and the shared `postgres`, and starts and stops
  with that stack. When its build, ports or variables change, that block changes too (point it out to the user).
- `compose.test.yaml` (`scripts/run-tests.*`, project `service-repair-test`) is standalone: it builds `service-repair`
  from the same Dockerfile, publishes no host port and uses the temporary `repair-test-db` (same values as
  `application-test.yml`).
- `scripts/run-tests.*` removes its own stack when it ends (also on Ctrl+C). Inspect it while it runs with
  `docker compose -p service-repair-test logs`.
- `scripts/reset-db.*` drops only the Repair Service tables and `repair_service_flyway_history` from the shared
  `retailcare` database (asks for confirmation unless `--yes` / `-Yes`). Keep its table list in sync with the
  migrations when a migration adds a table.
- Every script exists in two variants: `.sh` (bash, macOS and Linux; must run on the bash 3.2 that macOS ships, so
  no bash 4+ features such as `declare -A` or `mapfile`) and `.ps1` (Windows); change both together. No `.zsh`
  variant: zsh users run the `.sh` script, its shebang calls bash. No `.cmd` scripts: batch cannot clean up on
  Ctrl+C. Keep script messages ASCII. Line endings are fixed by `.gitattributes` (LF for sh, CRLF for ps1).

## Tests

- `*Test`: unit tests (surefire), no database: plain JUnit + Mockito, or `@WebMvcTest` for the HTTP layer.
- `*IT`: integration tests (failsafe), extend `IntegrationTest` (`@SpringBootTest` + MockMvc on `repair-test-db`,
  repair tables emptied before each test). Only for behaviour a real PostgreSQL shows: transactions, locks,
  idempotency, cascades.
- API tests: `collection-v1.json` (newman) against the running service.
- All three run with `scripts/run-tests.*`, after a Redocly lint of `openapi-v1.yaml` (errors fail the run).

## Tests must use the `test` profile

Annotate every Spring test that loads the application context (`@SpringBootTest`, `@DataJdbcTest`, ...) with
`@ActiveProfiles("test")`.

Without it the test falls back to the datasource in `src/main/resources/application.yml`, which is the **shared**
PostgreSQL (`retailcare`) of `infrastructure/docker-compose.yml`, and test data ends up there. With it,
`src/test/resources/application-test.yml` points the datasource at `repair-test-db`:

- inside `scripts/run-tests.*` the test stack provides `repair-test-db` (its `DB_*` variables point at the same
  database);
- outside it the host does not resolve and the test fails instead of writing to the shared database.
