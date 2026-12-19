# Service Registry Decision

## Decision

For the current Docker Compose deployment, RetailCare will continue to use Docker DNS and container/service names for internal service discovery. Eureka or Consul is not required yet.

## Rationale

- Compose provides stable service names and internal DNS on the shared network.
- The services have fixed single-instance deployments in the current environment.
- Adding Eureka or Consul would introduce additional operational components without a demonstrated current need.
- Docker DNS is sufficient for the existing local and Compose-based deployment model.

## Revisit triggers

Reassess a dedicated Service Registry when one or more of these conditions apply:

1. Multiple instances of a service run across hosts.
2. Service addresses change dynamically outside Docker Compose.
3. Client-side load balancing or registry-aware routing is required.
4. Deployment spans orchestrators or hosts that do not share a compatible DNS/network model.
5. Health-aware dynamic discovery becomes necessary for availability or scaling.

If revisited, document the target environment, instance lifecycle, discovery mode, security model, health checks, failover behavior, and migration plan before implementation.
