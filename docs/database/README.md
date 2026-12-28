# Database Documentation

The SQL schema files in this directory define **tables**; consolidated seeds
and test accounts live in [`docs/final/`](../final/). Docker Compose creates
separate databases for Sales, Identity, Inventory and Repair. See [database ports](../architecture/README.md).

- [`identity-service-schema.sql`](./Identity%20%26%20notification/identity-service-schema.sql)
- [`identity-service-seed.sql`](../final/identity-service-seed.sql) seeds all accounts in the test account list.
- [`inventory-schema.sql`](./inventory/inventory-schema.sql)
- [`inventory-seed.sql`](./inventory/inventory-seed.sql) adds demo Catalog
  products/variants, warehouses, and sample stock.
- [`crawl-seed.sql`](../final/crawl-seed.sql) adds the crawled Inventory
  catalog. It requires a UTF-8 Inventory database and loads image URLs served
  from `infrastructure/storage/products/crawl/`.
- [`sales-schema.sql`](./sales-and-warranty/sales-schema.sql) defines ten base tables, including payment cases, webhook events and inventory operations.
- [`sales-seed.sql`](../final/sales-seed.sql) adds customers,
  sample orders, payments, product units, and warranties. It uses the reserved
  demo Catalog variant IDs created by `inventory-seed.sql`.
- [`docs/final/`](../final/) is the consolidated folder for the account list and final seed files.
- Repair Assistant scenarios live in [`repair-seed-data.json`](../final/repair-seed-data.json)
  and are created through the APIs by `uv run seed.py` from `test-data/chatbot`.
  This keeps repair records linked to Sales customers/devices and Inventory variants.
- [`merge_database.sql`](./merge_database.sql) is an earlier merged schema.
  It contains tables that overlap with service schemas and must not be applied
  together with them.

## Docker initialization

Sales creates `sales_checkouts` at application startup through
[SalesSchemaInitializer](../../backend/sales-service/src/main/java/com/example/test_db/SalesSchemaInitializer.java).
The additive table stores a fingerprint and persistent Checkout UUID scoped to
the customer, a unique order reference, the payment method, reservation expiry,
and a reconciliation flag. It also applies to existing databases; no volume
reset or reseed is required.

The Compose PostgreSQL services mount their schema files into
`/docker-entrypoint-initdb.d`. PostgreSQL executes those files only when the
database data directory is initialized for the first time. Existing named
volumes are preserved across restarts, so adding or changing an init SQL mount
does not apply it to an existing database.

The Sales schema uses plain CREATE TABLE statements. Do not replay it on a populated database. Compare existing tables with the schema and apply only missing changes after a backup. Repair uses Flyway and Hibernate validation.

## Load sample data in Docker

On fresh volumes Identity and Inventory run their seeds automatically as 02-seed.sql. Sales mounts its seed separately. After the databases are ready, load Sales demo data explicitly from the repository root (example credentials from .env.example):

```powershell
docker compose --env-file .env -f infrastructure\docker-compose.yml exec -T sales-db psql -v ON_ERROR_STOP=1 -U retailcare -d sales -f /seed/sales-seed.sql
```

Inventory seed creates demo Catalog variants with reserved IDs `900001`-
`900008`, then resolves stock by SKU. Sales stores the matching variant IDs as
cross-service references and does not require a `product_variants` table in
its database. Identity seed accounts use the development password `RetailCare123!`; see
[`TEST_ACCOUNTS.md`](../final/TEST_ACCOUNTS.md). Do not use these accounts outside development/test.

Load the optional crawl catalog against an existing UTF-8 Inventory database
from the repository root. The script sets the psql client encoding and aborts
before inserting if the client or database encoding is not UTF-8:

```powershell
psql -v ON_ERROR_STOP=1 -h localhost -p 5434 -U retailcare -d inventory -f docs\final\crawl-seed.sql
```

`customers.user_id`, `orders.created_by`, and `order_items.variant_id` are
cross-service identifiers, not local foreign keys. Resolve those records
through the Identity and Catalog service APIs.
