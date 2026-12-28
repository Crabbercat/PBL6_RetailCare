# API Documentation

RetailCare services publish REST contracts as OpenAPI 3 specifications.

[Contract index](openapi/README.md) · [Backend route inventory](retailcare-route-inventory.md) · [Gateway examples](openapi/api-gateway.yaml)

## Client routes through the Gateway

Use the Gateway address (local Compose default: `http://localhost:8100`) for
web/mobile calls. `/api/v1/{service}` is the canonical external prefix for new
clients. Existing `/api/{service}` aliases remain available for compatibility.
The backend path is shown for comparison, not as a suffix to append to the client path.

| Action | Method | Client path | Backend path |
| --- | --- | --- | --- |
| Sign in | POST | `/api/v1/identity/auth/login` | Identity: `/auth/login` |
| Browse products | GET | `/api/v1/catalog/products` | Inventory: `/api/products` |
| Read stock | GET | `/api/v1/inventory` | Inventory: `/api/v1/inventory` |
| List warehouses | GET | `/api/v1/inventory/warehouses` | Inventory: `/api/v1/warehouses` |
| Reserve stock | POST | `/api/v1/inventory/reservations` | Inventory: `/api/inventory/reservations` |
| List suppliers | GET | `/api/v1/procurement/suppliers` | Inventory: `/api/procurement/suppliers` |
| Create purchase order | POST | `/api/v1/procurement/purchase-orders` | Inventory: `/api/procurement/purchase-orders` |
| Receiving | GET, POST | `/api/v1/catalog/admin/receiving/{id}` | Inventory: `/api/admin/receiving/{id}` |
| List orders | GET | `/api/v1/sales/orders` | Sales: `/api/orders` |
| Place order | POST | `/api/v1/sales/checkout` | Sales: `/api/checkout` |
| Track checkout | GET | `/api/v1/sales/checkout/{orderId}` | Sales: `/api/checkout/{orderId}` |
| Cancel checkout | POST | `/api/v1/sales/orders/{orderId}/cancel` | Sales: `/api/orders/{orderId}/cancel` |
| List order price snapshots | GET | `/api/v1/sales/orders/{orderId}/items` | Sales: `/api/orders/{orderId}/items` |
| List service requests | GET | `/api/v1/repair/service-requests` | Repair: `/api/repair-service/v1/service-requests` |
| Outbox health | GET | `/api/v1/sales/outbox/monitoring` | Sales: `/api/outbox/monitoring` |

The legacy `/api/inventory/v1/inventory` alias maps to `/api/v1/inventory`;
it does not repeat the `/api/v1/inventory` prefix. Procurement is a Gateway alias backed by Inventory. Use hyphenated `purchase-orders` for the workflow. The separate CRUD path `/api/v1/catalog/purchase_orders` maps to `/api/purchase_orders`.
See the [client URL builders](../../frontend/web/src/api/baseUrls.ts) and
[Gateway rewrite rules](../../backend/api-gateway/src/main/java/com/retailcare/gateway/ServiceProxyController.java).

## Version and errors

Checkout requires an authenticated customer with a linked Sales profile. Set
`CHECKOUT_GATEWAY_TOKEN` to the same dedicated secret in Gateway and Sales;
these routes fail closed without it. See the
[checkout implementation notes](../RETAILCARE_CHECKOUT_SOA_IMPROVEMENT.md).
Sales reads the authoritative price through Inventory's
`GET /api/product_variants/{id}/current-price`, which returns a JSON number
for an active sellable variant with an effective price, or `404` when no
eligible price exists.

`v1` denotes the public Gateway contract. Backend services retain their
existing internal paths (`/api/...`, Inventory `/api/v1/inventory/...`, Repair
`/api/repair-service/v1/...`). A v1 Gateway URL is rewritten to the corresponding
internal path; clients must not concatenate both prefixes.

For application errors handled by Sales, Inventory, Gateway, and Repair, the
JSON shape is `{ "code": "...", "message": "...", "details": [] }`.
`details` is an array of strings; common codes include `UNAUTHORIZED`,
`FORBIDDEN`, `NOT_FOUND`, `VALIDATION_ERROR`, `INVALID_TRANSITION`,
`UPSTREAM_ERROR`, and `INTERNAL_ERROR`. Unhandled framework/container errors
and Identity responses may still use their native format; do not assume
the shape for those responses without contract coverage. The Gateway forwards
backend responses unchanged, including their error bodies.

Contracts: [Gateway](./openapi/api-gateway.yaml),
[Sales](./openapi/sales-service.yaml),
[Inventory stock](../../backend/inventory-service/src/main/resources/openapi/inventory-api.yaml),
[Inventory reservations](./openapi/inventory-reservation-api.yaml), and
[Repair](../../backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml).

The Gateway test suite parses the Gateway, Sales and Inventory OpenAPI files and
checks canonical route declarations and the shared error schema. Gateway route
tests verify actual proxy rewrites (including legacy Inventory aliases); Sales
and Inventory tests verify representative error envelopes. Repair's `ApiContractIT`
runs with `docker compose -f backend/service-repair/compose.test.yaml run --rm -T repair-verify`
after bringing up its `repair-test-db` service; the hostname resolves only inside
that Compose network.

## Identity service

- Contract: [Identity](../../backend/identity-service/src/main/resources/openapi/api.yaml) and [authentication](../../backend/identity-service/src/main/resources/openapi/auth-api.yaml)
- Runtime documentation: `http://localhost:8101/swagger-ui.html`
- OpenAPI endpoint: `http://localhost:8101/v3/api-docs`

The identity contract covers users, roles, permissions, role-permission
assignments, and user notifications. The service generates controller
interfaces from the contract during the Maven build.

## Repair Assistant

Use the separate Go server at `http://localhost:8090/api/assistant/v1`, not the Java Gateway. Send a Bearer access token. Read `GET /config` before `POST /chat`; consume the response as NDJSON, not a single JSON object. Use `GET /queue/status` to check the queue, `PUT /consent` to set logging consent and `POST /events` for feedback. Model target operations require admin access. See [headers, payloads and errors](../../backend/assistant-gateway/README.md).
