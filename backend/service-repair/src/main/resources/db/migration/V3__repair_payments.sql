CREATE TABLE repair_payments (
    payment_id BIGSERIAL PRIMARY KEY,
    repair_id BIGINT NOT NULL REFERENCES repair_records (repair_id),
    customer_id BIGINT NOT NULL,
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    provider VARCHAR(30) NOT NULL,
    provider_transaction_id VARCHAR(100) NOT NULL UNIQUE,
    idempotency_key VARCHAR(100) NOT NULL,
    status VARCHAR(20) NOT NULL CHECK (status IN ('SUCCESS', 'FAILED', 'REFUNDED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_repair_payments_repair_idempotency UNIQUE (repair_id, idempotency_key)
);

CREATE INDEX idx_repair_payments_repair_id ON repair_payments (repair_id, created_at);
