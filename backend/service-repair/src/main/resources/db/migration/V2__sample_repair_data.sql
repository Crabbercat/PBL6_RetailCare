-- Idempotent demo records for the Repair Service tables.

INSERT INTO service_requests (request_id, customer_id, created_by, description, created_at)
VALUES
    (9001, 1001, 1001, 'Laptop does not power on after liquid exposure', now() - INTERVAL '3 days'),
    (9002, 1002, 1002, 'Phone battery drains unusually fast', now() - INTERVAL '1 day')
ON CONFLICT (request_id) DO NOTHING;

INSERT INTO service_request_items (item_id, request_id, variant_id, condition)
VALUES
    (5001, 9001, 900001, 'Device powers off immediately and shows no charging indicator'),
    (5002, 9002, 900003, 'Battery health is below expected capacity')
ON CONFLICT (item_id) DO NOTHING;

INSERT INTO repair_records (repair_id, item_id, technician_id, diagnosis, type, cost, status)
VALUES
    (7001, 5001, 3, 'Power circuit requires inspection', 'REPAIR', 1500000.00, 'WAITING_FOR_CUSTOMER_APPROVAL'),
    (7002, 5002, 3, 'Battery replacement recommended', 'WARRANTY', 0.00, 'DIAGNOSING')
ON CONFLICT (repair_id) DO NOTHING;

INSERT INTO repair_history (history_id, repair_id, updated_by, status, note)
VALUES
    (30001, 7001, 3, 'RECEIVED', 'Request received by service desk'),
    (30002, 7001, 3, 'DIAGNOSING', 'Technician inspected the device'),
    (30003, 7001, 3, 'WAITING_FOR_CUSTOMER_APPROVAL', 'Repair quote is ready'),
    (30004, 7002, 3, 'RECEIVED', 'Warranty inspection started'),
    (30005, 7002, 3, 'DIAGNOSING', 'Battery health is being checked')
ON CONFLICT (history_id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('service_requests', 'request_id'), GREATEST((SELECT MAX(request_id) FROM service_requests), 1), true);
SELECT setval(pg_get_serial_sequence('service_request_items', 'item_id'), GREATEST((SELECT MAX(item_id) FROM service_request_items), 1), true);
SELECT setval(pg_get_serial_sequence('repair_records', 'repair_id'), GREATEST((SELECT MAX(repair_id) FROM repair_records), 1), true);
SELECT setval(pg_get_serial_sequence('repair_history', 'history_id'), GREATEST((SELECT MAX(history_id) FROM repair_history), 1), true);
