# Final test data

This folder groups the seed files and login accounts used for development and
testing:

- [Identity seed](./identity-service-seed.sql) creates the base roles, one-role
  permission test accounts, two Repair technicians, and notifications.
- [Test accounts](./TEST_ACCOUNTS.md) lists every seeded login and password.
- [Sales seed](./sales-seed.sql) creates sample customers, orders, payments,
  sold devices, and warranties.
- [Inventory crawl seed](./crawl-seed.sql) adds the crawled product catalog.
- [Repair seed data](./repair-seed-data.json) defines the accounts, customers,
  products, devices, and repair scenarios used by the Repair Assistant tests.

## Repair Assistant scenarios

The Repair dataset is defined in [repair-seed-data.json](./repair-seed-data.json)
and loaded by `uv run seed.py` from `test-data/chatbot`. It creates the seven
documented repair scenarios (including assigned technicians, ownership,
diagnoses, and status histories) through the service APIs. Use this generator
instead of hand-inserting repair rows: repair data references customer/device
records owned by Sales and product variants owned by Inventory.

## Fresh database volumes

Identity initialization runs the seed automatically for a new database
volume. The Sales seed is mounted at `/seed/sales-seed.sql`; load it after the
services are ready using the command in [`docs/database/README.md`](../database/README.md).
The crawl seed is optional and can be loaded with the command in that same
database guide.

All credentials and sample records in this folder are for development/test
only. Never use them in production.
