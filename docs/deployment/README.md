# Deployment Documentation

## Checkout configuration

[Docker Compose](../../infrastructure/docker-compose.yml) passes
`CHECKOUT_GATEWAY_TOKEN` to both Gateway and Sales. Set it to the same dedicated
random secret in both services, distinct from `JWT_SECRET`. Keep it in the
deployment environment, not in Web/Flutter configuration or version control.
With no token configured, the new Checkout routes return `503`; legacy
routes do not depend on this setting.

Online payment uses MOCK only. To exercise callbacks, enable
`PAYMENT_MOCK_ENABLED` and provide `PAYMENT_MOCK_WEBHOOK_SECRET` to Sales in an
isolated test environment. MOCK is disabled by default.

See [Checkout implementation and verification](../RETAILCARE_CHECKOUT_SOA_IMPROVEMENT.md).
