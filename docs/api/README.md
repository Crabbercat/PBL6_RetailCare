# API Documentation

RetailCare services publish REST contracts as OpenAPI 3 specifications.

## Identity service

- Contract: [`openapi/identity-service.yaml`](./openapi/identity-service.yaml)
- Runtime documentation: `http://localhost:8081/swagger-ui.html`
- OpenAPI endpoint: `http://localhost:8081/v3/api-docs`

The identity contract covers users, roles, permissions, role-permission
assignments, and user notifications. The service generates controller
interfaces from the contract during the Maven build.
