# Database Documentation

The identity service schema and development seed data are kept as versioned SQL
files:

- [`identity-service-schema.sql`](./Identity%20%26%20notification/identity-service-schema.sql)
- [`identity-service-seed.sql`](./Identity%20%26%20notification/identity-service-seed.sql)
- [`merge_database.sql`](./merge_database.sql) defines the earlier merged 25-table
- [`sales-warranty-schema.sql`](./sales-warranty-schema.sql) defines the six
  tables owned by the Sales & Warranty service. The merged schema is retained
  as an earlier combined development schema.

## Initialize the Sales & Warranty database

Configure `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, and `PGPASSWORD` in
`frontend/web/.env`. For the local pgAdmin setup, `PGHOST=localhost`,
`PGPORT=5432`, `PGDATABASE=Sales`, and `PGUSER=postgres`.

Run the schema initializer from `frontend/web`:

```powershell
npm run db:init
```

The script applies `sales-warranty-schema.sql` in a transaction, verifies all
six owned tables, and does not seed data. Existing tables with all required
columns are preserved; only missing tables are created. It does not alter tables
belonging to Identity, Catalog, Inventory, Repair, or Procurement. If an
existing owned table is missing a required column, initialization stops without
changing the database so that the table can be reviewed first.

`customers.user_id`, `orders.created_by`, and `order_items.variant_id` are
cross-service identifiers, not local foreign keys. Resolve those records through
the Identity and Catalog service APIs.

The identity service has its own `DB_URL`, `DB_USERNAME`, and `DB_PASSWORD`
configuration in `backend/identity-service/src/main/resources/application.yml`.
