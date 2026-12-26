# Architecture Documentation

## Checkout

Web and Flutter use the same Gateway API. Identity authenticates the customer;
Sales owns order snapshots, payment state and the transactional outbox;
Inventory owns catalog prices and stock. Repair remains outside the checkout
flow. See [the Checkout architecture and state diagrams](../RETAILCARE_CHECKOUT_SOA_IMPROVEMENT.md).
