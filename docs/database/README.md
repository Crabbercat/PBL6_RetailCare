# Database Documentation

The identity service uses PostgreSQL. Its schema and development seed data are
kept as versioned SQL files:

- [`identity-service-schema.sql`](./identity-service-schema.sql)
- [`identity-service-seed.sql`](./identity-service-seed.sql)

The development Docker Compose database uses:

- URL: `jdbc:postgresql://127.0.0.1:5433/retailcare`
- Username: `retailcare`
- Password: `retailcare`

These are only development defaults. Override them with `DB_URL`,
`DB_USERNAME`, and `DB_PASSWORD` in other environments. Hibernate is configured
with `ddl-auto: validate`, so the schema must exist before the service starts.
