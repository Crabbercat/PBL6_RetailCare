# Database Documentation

The SQL files in this directory define **tables (schemas)**. Docker Compose
creates separate databases for Sales, Identity, and Inventory.

- [`identity-service-schema.sql`](./Identity%20%26%20notification/identity-service-schema.sql)
- [`identity-service-seed.sql`](./Identity%20%26%20notification/identity-service-seed.sql)
- [`inventory-schema.sql`](./inventory/inventory-schema.sql)
- [`inventory-seed.sql`](./inventory/inventory-seed.sql) adds sample stock
  after Catalog variants have been seeded in the Inventory database.
- [`sales-schema.sql`](./sales-and-warranty/sales-schema.sql) defines the six
  tables owned by the Sales & Warranty service.
- [`sales-seed.sql`](./sales-and-warranty/sales-seed.sql) contains example
  Sales data. Its order-item seed requires Catalog's `product_variants` table
  to be available in the Sales database.
- [`merge_database.sql`](./merge_database.sql) is an earlier merged schema.
  It contains tables that overlap with service schemas and must not be applied
  together with them.

## Docker initialization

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

Both seed scripts resolve product SKUs through `product_variants`. The
Inventory database must have Catalog's sample variants before its seed can
populate stock. The Sales database is separate and does not include Catalog's
`product_variants` table by default; load Catalog variants into that database
before running the Sales seed. The repository currently has no Catalog seed
script. These seed files are intentionally mounted outside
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
