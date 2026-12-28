-- Development/test seed for Identity and notifications.
-- All test accounts use RetailCare123! (BCrypt, matching BCryptPasswordEncoder).

-- Keep these four first: API authorization uses the corresponding role IDs 1-4.
INSERT INTO roles (role_name, description) VALUES
    ('ADMIN', 'System administrator'),
    ('MANAGER', 'Store manager'),
    ('STAFF', 'Store staff and repair technician'),
    ('CUSTOMER', 'Customer');

INSERT INTO permissions (permission_name) VALUES
    ('USER_VIEW'),
    ('USER_CREATE'),
    ('USER_UPDATE'),
    ('USER_DELETE'),
    ('PRODUCT_VIEW'),
    ('PRODUCT_CREATE'),
    ('PRODUCT_UPDATE'),
    ('PRODUCT_DELETE'),
    ('ORDER_VIEW'),
    ('ORDER_CREATE'),
    ('ORDER_UPDATE'),
    ('ORDER_CANCEL'),
    ('WARRANTY_VIEW'),
    ('WARRANTY_CREATE'),
    ('WARRANTY_UPDATE'),
    ('NOTIFICATION_VIEW'),
    ('NOTIFICATION_UPDATE');

-- One isolated role per permission supports permission-mapping tests.
INSERT INTO roles (role_name, description)
SELECT 'TEST_' || permission_name, 'Test role with only ' || permission_name
FROM permissions;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM roles r
CROSS JOIN permissions p
WHERE r.role_name = 'ADMIN';

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM roles r
JOIN permissions p ON p.permission_name IN (
    'USER_VIEW', 'USER_CREATE', 'USER_UPDATE',
    'PRODUCT_VIEW', 'PRODUCT_CREATE', 'PRODUCT_UPDATE',
    'ORDER_VIEW', 'ORDER_CREATE', 'ORDER_UPDATE', 'ORDER_CANCEL',
    'WARRANTY_VIEW', 'WARRANTY_CREATE', 'WARRANTY_UPDATE',
    'NOTIFICATION_VIEW', 'NOTIFICATION_UPDATE'
)
WHERE r.role_name = 'MANAGER';

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM roles r
JOIN permissions p ON p.permission_name IN (
    'PRODUCT_VIEW',
    'ORDER_VIEW', 'ORDER_CREATE', 'ORDER_UPDATE',
    'WARRANTY_VIEW', 'WARRANTY_CREATE',
    'NOTIFICATION_VIEW', 'NOTIFICATION_UPDATE'
)
WHERE r.role_name = 'STAFF';

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM roles r
JOIN permissions p ON p.permission_name IN (
    'PRODUCT_VIEW', 'ORDER_VIEW', 'ORDER_CREATE',
    'WARRANTY_VIEW', 'NOTIFICATION_VIEW'
)
WHERE r.role_name = 'CUSTOMER';

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM roles r
JOIN permissions p ON r.role_name = 'TEST_' || p.permission_name;

-- BCrypt hash of RetailCare123!; generated with the same Spring Security encoder as the service.
INSERT INTO users (role_id, username, email, password_hash, status)
SELECT r.role_id, a.username, a.email,
       '$2a$10$0mQLcQB2J4jJ7Ltoee0Nr.1xko5wW9vroeGNJAZbRN4TmGPEI.5iu',
       'ACTIVE'
FROM (VALUES
    ('ADMIN', 'test.admin', 'test.admin@retailcare.local'),
    ('MANAGER', 'test.manager', 'test.manager@retailcare.local'),
    ('STAFF', 'test.staff', 'test.staff@retailcare.local'),
    ('STAFF', 'test.technician', 'test.technician@retailcare.local'),
    ('STAFF', 'test.technician2', 'test.technician2@retailcare.local'),
    ('CUSTOMER', 'test.customer', 'test.customer@retailcare.local'),
    ('TEST_USER_VIEW', 'perm.user_view', 'perm.user_view@retailcare.local'),
    ('TEST_USER_CREATE', 'perm.user_create', 'perm.user_create@retailcare.local'),
    ('TEST_USER_UPDATE', 'perm.user_update', 'perm.user_update@retailcare.local'),
    ('TEST_USER_DELETE', 'perm.user_delete', 'perm.user_delete@retailcare.local'),
    ('TEST_PRODUCT_VIEW', 'perm.product_view', 'perm.product_view@retailcare.local'),
    ('TEST_PRODUCT_CREATE', 'perm.product_create', 'perm.product_create@retailcare.local'),
    ('TEST_PRODUCT_UPDATE', 'perm.product_update', 'perm.product_update@retailcare.local'),
    ('TEST_PRODUCT_DELETE', 'perm.product_delete', 'perm.product_delete@retailcare.local'),
    ('TEST_ORDER_VIEW', 'perm.order_view', 'perm.order_view@retailcare.local'),
    ('TEST_ORDER_CREATE', 'perm.order_create', 'perm.order_create@retailcare.local'),
    ('TEST_ORDER_UPDATE', 'perm.order_update', 'perm.order_update@retailcare.local'),
    ('TEST_ORDER_CANCEL', 'perm.order_cancel', 'perm.order_cancel@retailcare.local'),
    ('TEST_WARRANTY_VIEW', 'perm.warranty_view', 'perm.warranty_view@retailcare.local'),
    ('TEST_WARRANTY_CREATE', 'perm.warranty_create', 'perm.warranty_create@retailcare.local'),
    ('TEST_WARRANTY_UPDATE', 'perm.warranty_update', 'perm.warranty_update@retailcare.local'),
    ('TEST_NOTIFICATION_VIEW', 'perm.notification_view', 'perm.notification_view@retailcare.local'),
    ('TEST_NOTIFICATION_UPDATE', 'perm.notification_update', 'perm.notification_update@retailcare.local')
) AS a(role_name, username, email)
JOIN roles r ON r.role_name = a.role_name;

INSERT INTO notifications (user_id, message, is_read)
SELECT u.user_id, n.message, n.is_read
FROM (VALUES
    ('test.admin', 'Welcome to RetailCare test environment.', TRUE),
    ('test.manager', 'There are sample orders waiting for review.', FALSE),
    ('test.staff', 'A sample repair request is ready for processing.', FALSE),
    ('test.technician', 'A repair request has been assigned to you.', FALSE),
    ('test.customer', 'Your sample order and repair history are ready.', FALSE)
) AS n(username, message, is_read)
JOIN users u ON u.username = n.username;
