ALTER TABLE service_request_items ADD COLUMN serial_number VARCHAR(100);
ALTER TABLE service_request_items ADD COLUMN warranty_status VARCHAR(20);
ALTER TABLE service_request_items ADD COLUMN warranty_covered BOOLEAN;
