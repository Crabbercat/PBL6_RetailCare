-- ==========================================
-- SEED DATA
-- IDENTITY & NOTIFICATION DATABASE
-- ==========================================

-- ==========================================
-- 1. ROLES
-- ==========================================

INSERT INTO roles (role_name, description) VALUES
('ADMIN', 'System administrator'),
('MANAGER', 'Store manager'),
('STAFF', 'Store staff'),
('CUSTOMER', 'Customer');


-- ==========================================
-- 2. PERMISSIONS
-- ==========================================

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


-- ==========================================
-- 3. ROLE PERMISSIONS
-- ==========================================

-- ADMIN - tất cả quyền
INSERT INTO role_permissions (role_id, permission_id)
SELECT 1, permission_id
FROM permissions;


-- MANAGER
INSERT INTO role_permissions (role_id, permission_id)
SELECT 2, permission_id
FROM permissions
WHERE permission_name IN (
    'USER_VIEW',
    'USER_CREATE',
    'USER_UPDATE',

    'PRODUCT_VIEW',
    'PRODUCT_CREATE',
    'PRODUCT_UPDATE',

    'ORDER_VIEW',
    'ORDER_CREATE',
    'ORDER_UPDATE',
    'ORDER_CANCEL',

    'WARRANTY_VIEW',
    'WARRANTY_CREATE',
    'WARRANTY_UPDATE',

    'NOTIFICATION_VIEW',
    'NOTIFICATION_UPDATE'
);


-- STAFF
INSERT INTO role_permissions (role_id, permission_id)
SELECT 3, permission_id
FROM permissions
WHERE permission_name IN (
    'PRODUCT_VIEW',

    'ORDER_VIEW',
    'ORDER_CREATE',
    'ORDER_UPDATE',

    'WARRANTY_VIEW',
    'WARRANTY_CREATE',

    'NOTIFICATION_VIEW',
    'NOTIFICATION_UPDATE'
);


-- CUSTOMER
INSERT INTO role_permissions (role_id, permission_id)
SELECT 4, permission_id
FROM permissions
WHERE permission_name IN (
    'PRODUCT_VIEW',
    'ORDER_VIEW',
    'ORDER_CREATE',
    'WARRANTY_VIEW',
    'NOTIFICATION_VIEW'
);


-- ==========================================
-- 4. USERS
-- ==========================================

INSERT INTO users (
    role_id,
    username,
    email,
    password_hash,
    status
) VALUES
(
    1,
    'admin',
    'admin@electronics.com',
    '$2a$10$example_admin_hash',
    'ACTIVE'
),
(
    2,
    'manager01',
    'manager@electronics.com',
    '$2a$10$example_manager_hash',
    'ACTIVE'
),
(
    3,
    'staff01',
    'staff01@electronics.com',
    '$2a$10$example_staff_hash',
    'ACTIVE'
),
(
    3,
    'staff02',
    'staff02@electronics.com',
    '$2a$10$example_staff_hash',
    'ACTIVE'
),
(
    4,
    'customer01',
    'customer01@gmail.com',
    '$2a$10$example_customer_hash',
    'ACTIVE'
),
(
    4,
    'customer02',
    'customer02@gmail.com',
    '$2a$10$example_customer_hash',
    'ACTIVE'
);


-- ==========================================
-- 5. NOTIFICATIONS
-- ==========================================

INSERT INTO notifications (
    user_id,
    message,
    is_read
) VALUES

-- Admin
(
    1,
    'Welcome to Electronics Management System.',
    TRUE
),

-- Manager
(
    2,
    'There are 5 new orders waiting for processing.',
    FALSE
),
(
    2,
    'Monthly sales report is ready.',
    FALSE
),

-- Staff
(
    3,
    'Order #ORD-0001 has been assigned to you.',
    FALSE
),
(
    3,
    'Warranty request #WAR-0001 has been created.',
    TRUE
),

(
    4,
    'You have a new repair request assigned.',
    FALSE
),

-- Customer
(
    5,
    'Your order #ORD-0001 has been confirmed.',
    FALSE
),
(
    5,
    'Your warranty request #WAR-0001 is being processed.',
    FALSE
),
(
    6,
    'Your order #ORD-0002 has been shipped.',
    TRUE
);