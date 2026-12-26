ALTER TABLE service_request_items ADD COLUMN unit_id BIGINT;
ALTER TABLE service_request_items ADD CONSTRAINT repair_item_unit_positive CHECK (unit_id > 0);
