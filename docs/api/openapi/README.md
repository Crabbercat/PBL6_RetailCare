# OpenAPI Specifications

Store one OpenAPI contract per service in this directory.

- [`identity-service.yaml`](./identity-service.yaml): identity, authorization,
  and notification endpoints.
- [`sales-service.yaml`](./sales-service.yaml): API contract
  for customer, order, payment, product-unit, and warranty records owned by the
  Sales & Warranty service. The local Node API is a temporary adapter until
  these endpoints are implemented by the service backend. Catalog category and
  product reads are proxied to Catalog Service; set its base URL and endpoint
  paths in the local API configuration.
- [`inventory-reservation-api.yaml`](./inventory-reservation-api.yaml): internal
  inventory reservation, commit, and release contract used by Sales.
- [`repair-payment-api.yaml`](./repair-payment-api.yaml): internal mock payment
  contract for repair quotes.
