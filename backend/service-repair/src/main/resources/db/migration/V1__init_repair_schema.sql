-- Repair Service schema (docs/services/repair-service/DetailedSpecification.docx, sections 3.2, 3.4 and 6.4).
-- The database is shared with other services; customer_id, created_by, technician_id, updated_by, user_id and
-- variant_id refer to data owned by other services, so they have no physical foreign keys (database-per-service).

CREATE TABLE service_requests (
    request_id  BIGSERIAL    PRIMARY KEY,
    customer_id BIGINT       NOT NULL,
    created_by  BIGINT       NOT NULL,
    description TEXT         NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_service_requests_customer_id ON service_requests (customer_id);

CREATE TABLE service_request_items (
    item_id    BIGSERIAL PRIMARY KEY,
    request_id BIGINT    NOT NULL,
    variant_id BIGINT    NOT NULL,
    condition  TEXT      NOT NULL,
    CONSTRAINT fk_service_request_items_request
        FOREIGN KEY (request_id) REFERENCES service_requests (request_id)
);

CREATE INDEX idx_service_request_items_request_id ON service_request_items (request_id);

CREATE TABLE repair_records (
    repair_id     BIGSERIAL     PRIMARY KEY,
    item_id       BIGINT        NOT NULL,
    technician_id BIGINT,
    diagnosis     TEXT,
    type          VARCHAR(20),
    cost          NUMERIC(15, 2),
    repair_result TEXT,
    status        VARCHAR(40)   NOT NULL,
    completed_at  TIMESTAMPTZ,
    CONSTRAINT fk_repair_records_item
        FOREIGN KEY (item_id) REFERENCES service_request_items (item_id),
    CONSTRAINT uq_repair_records_item_id UNIQUE (item_id),
    CONSTRAINT ck_repair_records_status CHECK (status IN (
        'RECEIVED', 'DIAGNOSING', 'WAITING_FOR_CUSTOMER_APPROVAL', 'CANCELLED',
        'REPAIRING', 'COMPLETED', 'UNREPAIRABLE', 'RETURNED')),
    -- type and cost stay NULL until the diagnosis step.
    CONSTRAINT ck_repair_records_type CHECK (type IN ('WARRANTY', 'REPAIR')),
    CONSTRAINT ck_repair_records_cost CHECK (cost >= 0)
);

CREATE INDEX idx_repair_records_technician_id_status ON repair_records (technician_id, status);

CREATE TABLE repair_history (
    history_id BIGSERIAL   PRIMARY KEY,
    repair_id  BIGINT      NOT NULL,
    updated_by BIGINT      NOT NULL,
    status     VARCHAR(40) NOT NULL,
    note       TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT fk_repair_history_repair
        FOREIGN KEY (repair_id) REFERENCES repair_records (repair_id),
    CONSTRAINT ck_repair_history_status CHECK (status IN (
        'RECEIVED', 'DIAGNOSING', 'WAITING_FOR_CUSTOMER_APPROVAL', 'CANCELLED',
        'REPAIRING', 'COMPLETED', 'UNREPAIRABLE', 'RETURNED'))
);

CREATE INDEX idx_repair_history_repair_id_created_at ON repair_history (repair_id, created_at);

-- Idempotency-Key store (section 6.4). Prefixed because the database is shared with other services.
CREATE TABLE repair_service_idempotency_keys (
    idempotency_key UUID        NOT NULL,
    user_id         BIGINT      NOT NULL,
    request_hash    CHAR(64)    NOT NULL, -- SHA-256 (hex) of method, path and body
    status_code     INTEGER     NOT NULL,
    response_body   JSONB       NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT pk_repair_service_idempotency_keys PRIMARY KEY (idempotency_key, user_id)
);

-- Used by the periodic job that deletes keys older than 24 hours.
CREATE INDEX idx_repair_service_idempotency_keys_created_at ON repair_service_idempotency_keys (created_at);
