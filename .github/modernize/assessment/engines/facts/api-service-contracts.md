# API & Service Communication Contracts

RetailCare exposes a custom Spring MVC API Gateway on port 8081 in front of Identity, Inventory, Sales and Repair services. The web frontend currently calls the Gateway URL builders for all business APIs; service-to-service calls are synchronous REST calls.

## Service Catalog

| Service | Port | Category | Purpose |
|---|---:|---|---|
| API Gateway | 8081 | API layer | Authentication, route policy, proxying, correlation ID and CORS |
| Identity Service | 8082 | Business | Authentication, users, roles, permissions and notifications |
| Inventory Service | 8083 | Business | Catalog, inventory, reservations and procurement |
| Sales Service | 8084 | Business | Customers, orders, payments, product units and warranties |
| Repair Service | 8085 | Business | Repair requests, repair records and repair payments |
| Web frontend | Vite dev server | Client | React UI and API clients |

## API Endpoints Inventory

### Gateway routes

`ServiceProxyController` exposes the backward-compatible route `/api/{service}/**` for `catalog`, `inventory`, `sales`, `identity` and `repair`. The Gateway rewrites the prefix to the existing service paths:

| Frontend/Gateway route | Downstream route | Service |
|---|---|---|
| `/api/catalog/**` | `/api/**` | Inventory |
| `/api/inventory/**` | `/api/inventory/**` | Inventory |
| `/api/procurement/**` | Not implemented by proxy switch | Gateway route gap |
| `/api/sales/**` | `/api/**` | Sales |
| `/api/identity/auth/**` | `/auth/**` | Identity |
| `/api/identity/v1/**` | `/api/v1/**` | Identity |
| `/api/repair/**` | `/**` | Repair |

The frontend has a `procurementApiUrl` builder, but the Gateway switch has no `procurement` case. This is a verified route mismatch; current inventory admin clients use `/api/catalog/admin/**`, so the public procurement builder is currently unused.

### Frontend clients

| Client | Calls | Gateway builder |
|---|---|---|
| `catalog.ts` | `GET /categories`, `/products`, `/product_variants`, `/product_prices`; `GET /inventory` | catalog + inventory |
| `sales.ts` | customer, order, order item, payment, product-unit and warranty CRUD/read endpoints | sales |
| `admin.ts` | Sales customer/order/payment/unit/warranty management | sales |
| `inventory.ts` | inventory/transaction and admin table endpoints | inventory + catalog |
| `repair.ts` | service requests, repair records, history, diagnosis, decision, completion and payments | repair |
| `identity.ts` | register, login, refresh and logout | identity |
| `notifications.ts` | notification list/read/delete under `/v1` | identity |

### Service endpoint groups

| Service | Endpoint groups |
|---|---|
| Identity | `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/revoke`, password recovery, email verification; `/api/v1/users`, `/roles`, `/permissions`, role-permissions and notifications |
| Inventory | `/api/categories`, `/products`, `/product_variants`, `/product_prices`; `/api/inventory`, `/api/inventory/transactions`, `/api/inventory/reservations`; `/api/admin/**`; `/api/v1/warehouses`, `/api/v1/inventory/**`; suppliers and purchase orders |
| Sales | `/api/customers`, `/api/orders`, `/api/order-items`, `/api/payments`, `/api/product-units`, `/api/warranties`, `/api/payment-cases` |
| Repair | `/api/repair-service/v1/service-requests`, `/repair-records/**`, `/repair-records/{id}/payments` |

## Management & Observability Endpoints

| Service | Endpoint | Notes |
|---|---|---|
| Gateway | Spring Boot Actuator endpoints configured by dependency | No custom management mapping found in source |
| Identity/Inventory/Sales/Repair | Health checks in Dockerfiles/compose | Exact actuator exposure should be verified at runtime |
| Gateway | `X-Request-ID` response header | Added by correlation filter; forwarded to downstream services |

## DTOs & Contracts

The frontend uses hand-written TypeScript DTOs. The Inventory and Identity services publish OpenAPI YAML under their resources; Repair publishes `/v1/openapi-v1.yaml`. Sales uses controller/record DTOs without a checked-in OpenAPI document. The attached catalog snapshot confirms the catalog read models use snake_case fields such as `product_id`, `variant_id`, `start_at` and `end_at`, matching the frontend catalog mapper.

Verified contract risks:

- The frontend sends customer/user identifiers in several query/body fields. Gateway authentication headers are now available, but Sales and Repair do not yet consistently derive ownership from those trusted headers.
- The frontend exposes `procurementApiUrl`, while the Gateway does not route `procurement`.
- The Gateway forwards downstream error bodies unchanged, but network failures previously fell through to generic 500 handling; this is now mapped to 502/504.

## Communication Patterns

- Browser to Gateway: synchronous HTTP with Bearer access token and `X-Request-ID`.
- Gateway to services: synchronous `RestClient` proxy calls. Default connect timeout is 2 seconds and read timeout is 10 seconds; both are environment-configurable.
- Sales to Inventory: `InventoryReservationClient` calls reservation, commit, release and restock endpoints. Reservation failure attempts compensating release and returns a conflict to Sales.
- Repair to Sales: no direct client or REST call was found. Repair publishes optional notifications to Identity; any Sales data lookup is currently absent.
- CORS: Gateway origins are configurable with `CORS_ALLOWED_ORIGINS`; localhost patterns remain the default. Production should normally use a same-origin reverse proxy.
- Error handling: downstream HTTP status/body is preserved; connection/read failures return JSON 502/504. Logs include service, method, path, status and duration without logging tokens or bodies.
- Authentication forwarding: Gateway verifies the access JWT and injects `X-RetailCare-User-Id` and `X-RetailCare-Role-Id`, overriding client copies. Downstream services must still enforce these headers for complete ownership protection.

## Service Technology Matrix

| Service | Web | Data access | Discovery | Gateway | Actuator/health | Cache | Metrics |
|---|---|---|---|---|---|---|---|
| Gateway | Spring MVC | None | Environment URLs | Yes | Spring Actuator dependency | None found | Basic logging |
| Identity | Spring MVC | JDBC/JPA-style repositories | Environment URLs | No | Docker health check | None found | Basic logging |
| Inventory | Spring MVC | JDBC/JPA-style repositories | Environment URLs | No | Docker health check | None found | Basic logging |
| Sales | Spring MVC | Spring Data/JPA | Environment URL for Inventory | No | Docker health check | None found | Basic logging |
| Repair | Spring MVC | Spring Data/Flyway | Environment URL for Identity notifications | No | Docker health check | None found | Logbook/request logging |

## Service Communication Sequence

<!-- mermaid-checked: every participant uses `participant Id as "Label"`, no \n in aliases/messages/notes, every alt/opt/loop closed by end, no `:` inside any alias -->
~~~mermaid
sequenceDiagram
    participant Client as "Web Frontend"
    participant Gateway as "API Gateway"
    participant Sales as "Sales Service"
    participant Inventory as "Inventory Service"
    participant Repair as "Repair Service"
    participant Identity as "Identity Service"

    Client->>Gateway: POST /api/sales/orders
    Gateway->>Sales: POST /api/orders with identity headers
    Sales->>Inventory: POST /api/inventory/reservations
    alt Reservation succeeds
        Inventory-->>Sales: 201 reservation
        Sales-->>Gateway: 201 order
        Gateway-->>Client: 201 order response
    else Reservation fails
        Inventory-->>Sales: 4xx or 5xx
        Sales->>Inventory: DELETE release reservation
        Sales-->>Gateway: 409 conflict
        Gateway-->>Client: 409 error
    end
    Client->>Gateway: POST /api/repair/repair-records/id/payments
    Gateway->>Repair: POST repair payment with identity headers
    Repair-->>Gateway: payment response
    Gateway-->>Client: payment response
    opt Repair notifications enabled
        Repair->>Identity: POST /api/v1/users/id/notifications
        Identity-->>Repair: notification result
    end
~~~

## Verified Findings vs Upgrade Proposals

### Implemented verified fixes

- Environment-driven frontend Gateway base URL with same-origin production fallback.
- Shared frontend timeout and request ID transport.
- Gateway configurable CORS, upstream timeouts, correlation response/forwarding and 502/504 mapping.
- Gateway route and downstream response logging without credentials/body logging.

### Not changed because migration/specification is required

- No public endpoint or default port was changed.
- No new `/api/procurement` route was invented; it needs an explicit target service mapping.
- No Repair-to-Sales integration was invented because no Sales contract or required use case exists in the current source.
- Ownership enforcement in Sales/Repair still needs service-specific authorization changes and tests; forwarding identity headers alone is not sufficient.
