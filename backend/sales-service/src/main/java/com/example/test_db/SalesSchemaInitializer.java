package com.example.test_db;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import jakarta.annotation.PostConstruct;

@Component
public class SalesSchemaInitializer {
    private final JdbcTemplate jdbcTemplate;

    public SalesSchemaInitializer(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @PostConstruct
    void initialize() {
        jdbcTemplate.execute("ALTER TABLE orders ADD COLUMN IF NOT EXISTS warehouse_id INT");
        jdbcTemplate.execute("ALTER TABLE orders ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(100)");
        jdbcTemplate.execute("CREATE UNIQUE INDEX IF NOT EXISTS ux_order_idempotency ON orders (idempotency_key)");
        jdbcTemplate.execute("""
                CREATE TABLE IF NOT EXISTS order_status_history (
                    history_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    order_id INT NOT NULL,
                    from_status VARCHAR(50),
                    to_status VARCHAR(50) NOT NULL,
                    reason VARCHAR(255),
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """);
        jdbcTemplate.execute("""
                CREATE TABLE IF NOT EXISTS payment_cases (
                    case_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    order_id INT NOT NULL,
                    payment_id INT,
                    type VARCHAR(20) NOT NULL,
                    status VARCHAR(20) NOT NULL,
                    amount NUMERIC(12,2),
                    reason VARCHAR(500),
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    approved_at TIMESTAMP,
                    decision_reason VARCHAR(500),
                    restocked_at TIMESTAMP
                )
                """);
        jdbcTemplate.execute("ALTER TABLE payment_cases ADD COLUMN IF NOT EXISTS decision_reason VARCHAR(500)");
        jdbcTemplate.execute("ALTER TABLE payment_cases ADD COLUMN IF NOT EXISTS restocked_at TIMESTAMP");
        jdbcTemplate.execute("ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider VARCHAR(50) DEFAULT 'MOCK'");
        jdbcTemplate.execute("ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_transaction_id VARCHAR(100)");
        jdbcTemplate.execute("ALTER TABLE payments ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(100)");
        jdbcTemplate.execute("ALTER TABLE payments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP");
        jdbcTemplate.execute("CREATE UNIQUE INDEX IF NOT EXISTS ux_payment_idempotency ON payments (idempotency_key)");
    }
}
