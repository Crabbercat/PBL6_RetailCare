-- Sales & Warranty service-owned schema.
-- Identity user IDs and Catalog variant IDs are cross-service references only;
-- this database intentionally does not create foreign keys to those services.

CREATE TABLE customers (
    customer_id SERIAL PRIMARY KEY,
    user_id INT,
    fullname VARCHAR(150),
    phone VARCHAR(20),
    address TEXT,
    email VARCHAR(150)
);

CREATE TABLE orders (
    order_id SERIAL PRIMARY KEY,
    customer_id INT,
    created_by INT,
    total_amount NUMERIC(12,2),
    warehouse_id INT,
    status VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_order_customer
        FOREIGN KEY(customer_id)
        REFERENCES customers(customer_id)
);

CREATE TABLE order_items (
    order_item_id SERIAL PRIMARY KEY,
    order_id INT NOT NULL,
    variant_id INT NOT NULL,
    quantity INT,
    unit_price NUMERIC(12,2),
    subtotal NUMERIC(12,2),
    CONSTRAINT fk_order_item_order
        FOREIGN KEY(order_id)
        REFERENCES orders(order_id)
);

CREATE TABLE payments (
    payment_id SERIAL PRIMARY KEY,
    order_id INT NOT NULL,
    amount NUMERIC(12,2),
    method VARCHAR(50),
    status VARCHAR(50),
    paid_at TIMESTAMP,
    provider VARCHAR(50) DEFAULT 'MOCK',
    provider_transaction_id VARCHAR(100),
    idempotency_key VARCHAR(100),
    updated_at TIMESTAMP,
    CONSTRAINT fk_payment_order
        FOREIGN KEY(order_id)
        REFERENCES orders(order_id)
);

CREATE UNIQUE INDEX ux_payment_idempotency
    ON payments(idempotency_key);

CREATE TABLE order_status_history (
    history_id SERIAL PRIMARY KEY,
    order_id INT NOT NULL,
    from_status VARCHAR(50),
    to_status VARCHAR(50) NOT NULL,
    reason VARCHAR(255),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE payment_cases (
    case_id SERIAL PRIMARY KEY,
    order_id INT NOT NULL,
    payment_id INT,
    type VARCHAR(20) NOT NULL,
    status VARCHAR(20) NOT NULL,
    amount NUMERIC(12,2),
    reason VARCHAR(500),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    approved_at TIMESTAMP
);

CREATE TABLE inventory_operations (
    operation_id BIGSERIAL PRIMARY KEY,
    order_id INT NOT NULL REFERENCES orders(order_id),
    operation_type VARCHAR(20) NOT NULL,
    operation_key VARCHAR(200) NOT NULL UNIQUE,
    case_id INT,
    target_order_status VARCHAR(50),
    warehouse_id INT,
    variant_id INT,
    quantity INT,
    release_before_restock BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    attempts INT NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    lease_until TIMESTAMP,
    last_error VARCHAR(1000),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ix_inventory_operations_due
    ON inventory_operations (status, next_attempt_at);

CREATE TABLE payment_webhook_events (
    event_id VARCHAR(150) PRIMARY KEY,
    payment_id INT NOT NULL,
    event_status VARCHAR(20) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE product_units (
    unit_id SERIAL PRIMARY KEY,
    order_item_id INT NOT NULL,
    customer_id INT,
    serial_number VARCHAR(100) UNIQUE NOT NULL,
    sold_at TIMESTAMP,
    status VARCHAR(50),
    CONSTRAINT fk_unit_order_item
        FOREIGN KEY(order_item_id)
        REFERENCES order_items(order_item_id),
    CONSTRAINT fk_unit_customer
        FOREIGN KEY(customer_id)
        REFERENCES customers(customer_id)
);

CREATE TABLE warranties (
    warranty_id SERIAL PRIMARY KEY,
    unit_id INT NOT NULL,
    type VARCHAR(50),
    start_date TIMESTAMP,
    end_date TIMESTAMP,
    status VARCHAR(50),
    CONSTRAINT fk_warranty_unit
        FOREIGN KEY(unit_id)
        REFERENCES product_units(unit_id)
);
