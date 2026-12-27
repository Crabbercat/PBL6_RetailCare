package com.retailcare.inventory;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import jakarta.annotation.PostConstruct;

@Component
public class InventorySchemaInitializer {
    private final JdbcTemplate jdbcTemplate;

    public InventorySchemaInitializer(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @PostConstruct
    void initialize() throws java.sql.SQLException {
        try (var connection = jdbcTemplate.getDataSource().getConnection()) {
            if ("PostgreSQL".equals(connection.getMetaData().getDatabaseProductName())) {
                jdbcTemplate.execute("CREATE UNIQUE INDEX IF NOT EXISTS ux_inventory_warehouse_variant ON inventory (warehouse_id, variant_id)");
                jdbcTemplate.execute("CREATE UNIQUE INDEX IF NOT EXISTS ux_product_variants_sku ON product_variants (lower(trim(sku))) WHERE trim(sku) <> ''");
            }
        }
        jdbcTemplate.execute("""
                CREATE TABLE IF NOT EXISTS inventory_reservations (
                    reservation_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    order_id INT NOT NULL,
                    warehouse_id INT NOT NULL,
                    variant_id INT NOT NULL,
                    quantity INT NOT NULL CHECK (quantity > 0),
                    status VARCHAR(20) NOT NULL,
                    expires_at TIMESTAMP NOT NULL,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    released_at TIMESTAMP
                )
                """);
        jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_inventory_reservation_lookup ON inventory_reservations (warehouse_id, variant_id, status, expires_at)");
        jdbcTemplate.execute("ALTER TABLE inventory_transactions ADD COLUMN IF NOT EXISTS order_id INT");
        jdbcTemplate.execute(
                "ALTER TABLE inventory_transactions ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(150)");
        // The default is set separately, so transactions saved before this column existed keep an empty date.
        jdbcTemplate.execute("ALTER TABLE inventory_transactions ADD COLUMN IF NOT EXISTS created_at TIMESTAMP");
        jdbcTemplate.execute("ALTER TABLE inventory_transactions ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP");
        jdbcTemplate.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS ux_inventory_transactions_idempotency " +
                        "ON inventory_transactions (idempotency_key)");
    }
}
