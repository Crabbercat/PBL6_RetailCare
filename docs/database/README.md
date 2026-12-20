# Database Documentation

The SQL files in this directory define **tables (schemas)**. Docker Compose
creates separate databases for Sales, Identity, and Inventory.

- [`identity-service-schema.sql`](./Identity%20%26%20notification/identity-service-schema.sql)
- [`identity-service-seed.sql`](./Identity%20%26%20notification/identity-service-seed.sql)
- [`inventory-schema.sql`](./inventory/inventory-schema.sql)
- [`inventory-seed.sql`](./inventory/inventory-seed.sql) adds demo Catalog
  products/variants, warehouses, and sample stock.
- [`sales-schema.sql`](./sales-and-warranty/sales-schema.sql) defines the six
  tables owned by the Sales & Warranty service.
- [`sales-seed.sql`](./sales-and-warranty/sales-seed.sql) adds customers,
  sample orders, payments, product units, and warranties. It uses the reserved
  demo Catalog variant IDs created by `inventory-seed.sql`.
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

Sales uses the `sales` database and `sales_postgres_data` volume. To apply its
schema to an already initialized Sales database without deleting its data, run
this from the repository root:

```powershell
docker compose -f infrastructure\docker-compose.yml exec -T sales-db psql -v ON_ERROR_STOP=1 -U retailcare -d sales -f /docker-entrypoint-initdb.d/01-schema.sql
```

## Load sample data in Docker

The seed files are mounted under `/seed` in their respective database
containers. Start both databases:

```powershell
docker compose -f infrastructure\docker-compose.yml up -d inventory-db sales-db
```

For an existing Inventory database, apply its schema first if the tables do
not exist, then load the sample stock:

```powershell
docker compose -f infrastructure\docker-compose.yml exec -T inventory-db psql -v ON_ERROR_STOP=1 -U retailcare -d inventory -f /docker-entrypoint-initdb.d/01-schema.sql
docker compose -f infrastructure\docker-compose.yml exec -T inventory-db psql -v ON_ERROR_STOP=1 -U retailcare -d inventory -f /seed/inventory-seed.sql
```

Load Sales sample data with:

```powershell
docker compose -f infrastructure\docker-compose.yml exec -T sales-db psql -v ON_ERROR_STOP=1 -U retailcare -d sales -f /seed/sales-seed.sql
```

Inventory seed creates demo Catalog variants with reserved IDs `900001`-
`900008`, then resolves stock by SKU. Sales stores the matching variant IDs as
cross-service references and does not require a `product_variants` table in
its database. These seed files are intentionally mounted outside
`/docker-entrypoint-initdb.d` so they are run explicitly, not automatically
during database initialization.

Identity and Inventory schemas are mounted to their respective database
containers. Service Repair manages its tables through Flyway migrations.
The `identity-service-seed.sql` file is optional example data and contains
placeholder password hashes; do not use those accounts for real
authentication.

`customers.user_id`, `orders.created_by`, and `order_items.variant_id` are
cross-service identifiers, not local foreign keys. Resolve those records
through the Identity and Catalog service APIs.
