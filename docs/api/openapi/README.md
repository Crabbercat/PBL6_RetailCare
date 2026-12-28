# OpenAPI Specifications

Contracts remain beside their generator inputs when a service owns them; the
Sales contract is maintained here.

- [Identity Service](../../../backend/identity-service/src/main/resources/openapi/api.yaml):
  users, roles, permissions, and notifications. Authentication endpoints are
  documented separately in
  [auth-api.yaml](../../../backend/identity-service/src/main/resources/openapi/auth-api.yaml).
- [Inventory Service](../../../backend/inventory-service/src/main/resources/openapi/inventory-api.yaml):
  inventory reads and stock transactions. Catalog resources are in
  [catalog-api.yaml](../../../backend/inventory-service/src/main/resources/openapi/catalog-api.yaml),
  and suppliers/purchase orders are in
  [procurement-api.yaml](../../../backend/inventory-service/src/main/resources/openapi/procurement-api.yaml).
  [inventory-resources-api.yaml](../../../backend/inventory-service/src/main/resources/openapi/inventory-resources-api.yaml)
  documents warehouse, inventory-row, and transaction CRUD.
- [Sales Service](./sales-service.yaml): customers, orders, payments, product
  units, and warranties.
- [Repair Service](../../../backend/service-repair/src/main/resources/openapi/v1/openapi-v1.yaml):
  repair requests, records, state transitions, and history.

[Gateway examples](api-gateway.yaml) cover selected aliases, not every controller. Use the [route inventory](../retailcare-route-inventory.md) for backend paths and the [client guide](../README.md) for rewrites and the separate Assistant API. Server URLs use Compose host defaults.
Inventory's `inventory-api.yaml` is the input to OpenAPI Generator; the other
Inventory resource contracts document the existing manually implemented CRUD
controllers.
- [`inventory-reservation-api.yaml`](./inventory-reservation-api.yaml): internal
  inventory reservation, commit, and release contract used by Sales.
- [`repair-payment-api.yaml`](./repair-payment-api.yaml): internal mock payment
  contract for repair quotes.
