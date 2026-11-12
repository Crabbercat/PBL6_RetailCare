-- =============================================================
-- RetailCare - all sample data (consolidated)
-- PostgreSQL
--
-- Run schema creation/migrations before this file.
-- The source datasets are ordered by their foreign-key dependencies.
-- =============================================================

\set ON_ERROR_STOP on

-- =============================================================
-- Identity & notification seed
-- =============================================================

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

-- ADMIN - táº¥t cáº£ quyá»n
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

-- =============================================================
-- Inventory/catalog/procurement seed
-- =============================================================

-- =====================================================
-- inventory-seed.sql
-- Inventory Service persistent seed
-- Requires Catalog Service seed to be available.
-- PostgreSQL
-- =====================================================

BEGIN;

-- -----------------------------------------------------
-- 1. Demo Catalog variants used by both sample datasets
-- IDs are reserved for this local demo and mirrored by Sales seed.
-- -----------------------------------------------------

INSERT INTO categories (name, description)
SELECT 'RetailCare Demo Products', 'Sample Catalog data for local development'
WHERE NOT EXISTS (
    SELECT 1
    FROM categories
    WHERE name = 'RetailCare Demo Products'
);

INSERT INTO products (category_id, name, brand, description, status)
SELECT c.category_id, v.name, v.brand, v.description, 'ACTIVE'
FROM (
    VALUES
        ('Laptop Pro 14', 'NovaTech', 'Sample 14-inch laptop'),
        ('Laptop Air 15', 'NovaTech', 'Sample 15-inch laptop'),
        ('Smartphone Max', 'Orion', 'Sample 256 GB smartphone'),
        ('Tablet Mini', 'Orion', 'Sample 10-inch tablet'),
        ('Wireless Mouse', 'ClickPro', 'Sample wireless mouse'),
        ('Mechanical Keyboard', 'KeyForge', 'Sample mechanical keyboard'),
        ('USB-C Hub', 'Connecta', 'Sample USB-C hub'),
        ('Wi-Fi Access Point', 'Photon', 'Sample wireless access point')
) AS v(name, brand, description)
CROSS JOIN categories c
WHERE c.name = 'RetailCare Demo Products'
  AND NOT EXISTS (
      SELECT 1
      FROM products p
      WHERE p.name = v.name
  );

-- -----------------------------------------------------
-- 1b. Product categories and category assignments
-- -----------------------------------------------------

INSERT INTO categories (name, description)
SELECT v.name, v.description
FROM (VALUES
    ('Laptops', 'Portable computers for work and study'),
    ('Phones', 'Smartphones and mobile devices'),
    ('Tablets', 'Portable touchscreen tablets'),
    ('Accessories', 'Keyboards, mice and USB accessories'),
    ('Networking', 'Network connectivity equipment')
) AS v(name, description)
WHERE NOT EXISTS (SELECT 1 FROM categories c WHERE c.name = v.name);

-- Normalize names from the original demo seed before assigning products.
UPDATE categories
SET name = 'Phones', description = 'Smartphones and mobile devices'
WHERE name = 'Phones and Tablets'
  AND NOT EXISTS (SELECT 1 FROM categories c WHERE c.name = 'Phones');

UPDATE categories
SET name = 'Accessories', description = 'Keyboards, mice and USB accessories'
WHERE name = 'Computer Accessories'
  AND NOT EXISTS (SELECT 1 FROM categories c WHERE c.name = 'Accessories');

UPDATE categories
SET name = 'Phones', description = 'Smartphones and mobile devices'
WHERE LOWER(name) = 'mobile phones'
  AND NOT EXISTS (SELECT 1 FROM categories c WHERE c.name = 'Phones');

UPDATE products
SET category_id = CASE
    WHEN name IN ('Laptop Pro 14', 'Laptop Air 15')
        THEN (SELECT category_id FROM categories WHERE name = 'Laptops')
    WHEN name = 'Smartphone Max'
        THEN (SELECT category_id FROM categories WHERE name = 'Phones')
    WHEN name = 'Tablet Mini'
        THEN (SELECT category_id FROM categories WHERE name = 'Tablets')
    WHEN name IN ('Wireless Mouse', 'Mechanical Keyboard', 'USB-C Hub')
        THEN (SELECT category_id FROM categories WHERE name = 'Accessories')
    WHEN name = 'Wi-Fi Access Point'
        THEN (SELECT category_id FROM categories WHERE name = 'Networking')
    ELSE category_id
END
WHERE name IN (
    'Laptop Pro 14', 'Laptop Air 15', 'Smartphone Max', 'Tablet Mini',
    'Wireless Mouse', 'Mechanical Keyboard', 'USB-C Hub', 'Wi-Fi Access Point'
);

-- The demo-only bucket is no longer a product category after reassignment.
DELETE FROM categories c
WHERE c.name = 'RetailCare Demo Products'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.category_id = c.category_id);

-- Remove obsolete empty names left by older seed versions.
DELETE FROM categories c
WHERE c.name IN ('Phones and Tablets', 'Computer Accessories')
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.category_id = c.category_id);

UPDATE products
SET category_id = NULL
WHERE category_id IN (SELECT category_id FROM categories WHERE LOWER(name) IN ('television', 'televisions'));

UPDATE products
SET category_id = (SELECT category_id FROM categories WHERE name = 'Phones')
WHERE category_id IN (
    SELECT category_id FROM categories
    WHERE LOWER(name) IN ('mobile phones', 'phones and tablets')
);

UPDATE products
SET category_id = (SELECT category_id FROM categories WHERE name = 'Accessories')
WHERE category_id IN (
    SELECT category_id FROM categories
    WHERE LOWER(name) = 'computer accessories'
);

UPDATE products
SET category_id = NULL
WHERE category_id IN (
    SELECT category_id FROM categories
    WHERE LOWER(name) = 'retailcare demo products'
);

DELETE FROM categories c
WHERE LOWER(c.name) IN ('television', 'televisions', 'mobile phones', 'retailcare demo products')
   OR c.name IN ('Phones and Tablets', 'Computer Accessories');

INSERT INTO product_variants (
    variant_id,
    product_id,
    sku,
    name,
    specifications,
    status
)
OVERRIDING SYSTEM VALUE
SELECT v.variant_id, p.product_id, v.sku, v.name, v.specifications, 'ACTIVE'
FROM (
    VALUES
        (900001, 'NT-LP14-I5-16', 'Laptop Pro 14 - i5 / 16 GB', 'Intel Core i5, 16 GB RAM'),
        (900002, 'NT-LA15-I7-16', 'Laptop Air 15 - i7 / 16 GB', 'Intel Core i7, 16 GB RAM'),
        (900003, 'OR-SMX-256', 'Smartphone Max - 256 GB', '256 GB storage'),
        (900004, 'OR-TM10-128', 'Tablet Mini - 128 GB', '10-inch display, 128 GB'),
        (900005, 'CP-WM01', 'Wireless Mouse', '2.4 GHz wireless'),
        (900006, 'KF-MK01', 'Mechanical Keyboard', 'Mechanical switches'),
        (900007, 'CN-HUB7', 'USB-C Hub 7-in-1', '7-in-1 USB-C hub'),
        (900008, 'PH-AP01', 'Wi-Fi Access Point', 'Dual-band Wi-Fi')
) AS v(variant_id, sku, name, specifications)
JOIN products p
    ON p.name = CASE v.sku
        WHEN 'NT-LP14-I5-16' THEN 'Laptop Pro 14'
        WHEN 'NT-LA15-I7-16' THEN 'Laptop Air 15'
        WHEN 'OR-SMX-256' THEN 'Smartphone Max'
        WHEN 'OR-TM10-128' THEN 'Tablet Mini'
        WHEN 'CP-WM01' THEN 'Wireless Mouse'
        WHEN 'KF-MK01' THEN 'Mechanical Keyboard'
        WHEN 'CN-HUB7' THEN 'USB-C Hub'
        WHEN 'PH-AP01' THEN 'Wi-Fi Access Point'
    END
WHERE NOT EXISTS (
    SELECT 1 FROM product_variants pv WHERE pv.variant_id = v.variant_id
)
AND NOT EXISTS (
    SELECT 1 FROM product_variants pv WHERE pv.sku = v.sku
);

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM (VALUES
            (900001, 'NT-LP14-I5-16'),
            (900002, 'NT-LA15-I7-16'),
            (900003, 'OR-SMX-256'),
            (900004, 'OR-TM10-128'),
            (900005, 'CP-WM01'),
            (900006, 'KF-MK01'),
            (900007, 'CN-HUB7'),
            (900008, 'PH-AP01')
        ) AS expected(variant_id, sku)
        LEFT JOIN product_variants pv
            ON pv.variant_id = expected.variant_id
           AND pv.sku = expected.sku
        WHERE pv.variant_id IS NULL
    ) THEN
        RAISE EXCEPTION 'Demo Catalog variant IDs conflict with existing product_variants';
    END IF;
END $$;

SELECT setval(
    pg_get_serial_sequence('product_variants', 'variant_id'),
    GREATEST((SELECT COALESCE(MAX(variant_id), 1) FROM product_variants), 1),
    true
);

-- -----------------------------------------------------
-- 1c. Active demo prices used by Home and Shop
-- -----------------------------------------------------

INSERT INTO product_prices (variant_id, price, start_at, end_at)
SELECT v.variant_id, v.price, CURRENT_TIMESTAMP - INTERVAL '30 days', NULL
FROM (VALUES
    (900001, 24990000.00::NUMERIC),
    (900002, 32990000.00::NUMERIC),
    (900003, 18990000.00::NUMERIC),
    (900004, 8990000.00::NUMERIC),
    (900005, 450000.00::NUMERIC),
    (900006, 1690000.00::NUMERIC),
    (900007, 1290000.00::NUMERIC),
    (900008, 2490000.00::NUMERIC)
) AS v(variant_id, price)
WHERE NOT EXISTS (
    SELECT 1 FROM product_prices pp
    WHERE pp.variant_id = v.variant_id
      AND pp.end_at IS NULL
      AND pp.start_at <= CURRENT_TIMESTAMP
);

-- -----------------------------------------------------
-- 2. Warehouses
-- -----------------------------------------------------

INSERT INTO warehouses (name, address, status)
SELECT v.name, v.address, 'ACTIVE'
FROM (
    VALUES
        (
            'Main Warehouse',
            'Lot A, Industrial Zone, Nha Trang, Khanh Hoa'
        ),
        (
            'HCMC Distribution Center',
            'District 12, Ho Chi Minh City'
        )
) AS v(name, address)
WHERE NOT EXISTS (
    SELECT 1
    FROM warehouses w
    WHERE w.name = v.name
);

-- -----------------------------------------------------
-- 3. Opening inventory
-- variant_id values are resolved using the sample Catalog SKU.
-- -----------------------------------------------------

INSERT INTO inventory (
    warehouse_id,
    variant_id,
    quantity,
    updated_at
)
SELECT
    w.warehouse_id,
    pv.variant_id,
    v.quantity,
    CURRENT_TIMESTAMP
FROM (
    VALUES
        ('Main Warehouse', 'NT-LP14-I5-16', 20),
        ('Main Warehouse', 'NT-LA15-I7-16', 15),
        ('Main Warehouse', 'OR-SMX-256',    30),
        ('Main Warehouse', 'OR-TM10-128',   25),
        ('Main Warehouse', 'CP-WM01',      100),
        ('Main Warehouse', 'KF-MK01',       50),
        ('Main Warehouse', 'CN-HUB7',       60),
        ('Main Warehouse', 'PH-AP01',       20),

        ('HCMC Distribution Center', 'NT-LP14-I5-16', 10),
        ('HCMC Distribution Center', 'NT-LA15-I7-16', 10),
        ('HCMC Distribution Center', 'OR-SMX-256',    15),
        ('HCMC Distribution Center', 'OR-TM10-128',   15),
        ('HCMC Distribution Center', 'CP-WM01',       50),
        ('HCMC Distribution Center', 'KF-MK01',       25),
        ('HCMC Distribution Center', 'CN-HUB7',       30),
        ('HCMC Distribution Center', 'PH-AP01',       10)
) AS v(warehouse_name, sku, quantity)
JOIN warehouses w
    ON w.name = v.warehouse_name
JOIN product_variants pv
    ON pv.sku = v.sku
WHERE NOT EXISTS (
    SELECT 1
    FROM inventory i
    WHERE i.warehouse_id = w.warehouse_id
      AND i.variant_id = pv.variant_id
);

-- -----------------------------------------------------
-- 4. Opening stock transactions
-- The SEED_OPENING type identifies seed transactions.
-- -----------------------------------------------------

INSERT INTO inventory_transactions (
    warehouse_id,
    variant_id,
    quantity,
    type,
    created_by
)
SELECT
    w.warehouse_id,
    pv.variant_id,
    v.quantity,
    'SEED_OPENING',
    9001
FROM (
    VALUES
        ('Main Warehouse', 'NT-LP14-I5-16', 20),
        ('Main Warehouse', 'NT-LA15-I7-16', 15),
        ('Main Warehouse', 'OR-SMX-256',    30),
        ('Main Warehouse', 'OR-TM10-128',   25),
        ('Main Warehouse', 'CP-WM01',      100),
        ('Main Warehouse', 'KF-MK01',       50),
        ('Main Warehouse', 'CN-HUB7',       60),
        ('Main Warehouse', 'PH-AP01',       20),

        ('HCMC Distribution Center', 'NT-LP14-I5-16', 10),
        ('HCMC Distribution Center', 'NT-LA15-I7-16', 10),
        ('HCMC Distribution Center', 'OR-SMX-256',    15),
        ('HCMC Distribution Center', 'OR-TM10-128',   15),
        ('HCMC Distribution Center', 'CP-WM01',       50),
        ('HCMC Distribution Center', 'KF-MK01',       25),
        ('HCMC Distribution Center', 'CN-HUB7',       30),
        ('HCMC Distribution Center', 'PH-AP01',       10)
) AS v(warehouse_name, sku, quantity)
JOIN warehouses w
    ON w.name = v.warehouse_name
JOIN product_variants pv
    ON pv.sku = v.sku
WHERE NOT EXISTS (
    SELECT 1
    FROM inventory_transactions t
    WHERE t.warehouse_id = w.warehouse_id
      AND t.variant_id = pv.variant_id
      AND t.type = 'SEED_OPENING'
);

-- -----------------------------------------------------
-- 5. Procurement sample data
-- -----------------------------------------------------

INSERT INTO suppliers (name, phone, email, address, status)
SELECT v.name, v.phone, v.email, v.address, 'ACTIVE'
FROM (VALUES
    ('NovaTech Distribution', '0909000001', 'sales@novatech.example', 'District 1, Ho Chi Minh City'),
    ('Orion Devices Vietnam', '0909000002', 'orders@orion.example', 'Hai Chau, Da Nang'),
    ('Connecta Supplies', '0909000003', 'hello@connecta.example', 'Nha Trang, Khanh Hoa')
) AS v(name, phone, email, address)
WHERE NOT EXISTS (SELECT 1 FROM suppliers s WHERE s.email = v.email);

INSERT INTO purchase_orders (supplier_id, created_by, status, total_amount)
SELECT s.supplier_id, 1, v.status, v.total_amount
FROM (VALUES
    ('NovaTech Distribution', 'RECEIVED', 499800000.00::NUMERIC),
    ('Orion Devices Vietnam', 'APPROVED', 179100000.00::NUMERIC),
    ('Connecta Supplies', 'DRAFT', 38700000.00::NUMERIC)
) AS v(supplier_name, status, total_amount)
JOIN suppliers s ON s.name = v.supplier_name
WHERE NOT EXISTS (
    SELECT 1 FROM purchase_orders po
    WHERE po.supplier_id = s.supplier_id AND po.status = v.status
);

INSERT INTO purchase_order_items (purchase_order_id, variant_id, quantity, unit_price)
SELECT po.purchase_order_id, v.variant_id, v.quantity, v.unit_price
FROM (VALUES
    ('NovaTech Distribution', 'RECEIVED', 900001, 20000000.00::NUMERIC, 20),
    ('NovaTech Distribution', 'RECEIVED', 900002, 27000000.00::NUMERIC, 10),
    ('Orion Devices Vietnam', 'APPROVED', 900003, 15000000.00::NUMERIC, 10),
    ('Orion Devices Vietnam', 'APPROVED', 900004, 7000000.00::NUMERIC, 9),
    ('Connecta Supplies', 'DRAFT', 900007, 1100000.00::NUMERIC, 15)
) AS v(supplier_name, order_status, variant_id, unit_price, quantity)
JOIN suppliers s ON s.name = v.supplier_name
JOIN purchase_orders po ON po.supplier_id = s.supplier_id AND po.status = v.order_status
WHERE NOT EXISTS (
    SELECT 1 FROM purchase_order_items poi
    WHERE poi.purchase_order_id = po.purchase_order_id AND poi.variant_id = v.variant_id
);

COMMIT;

-- =============================================================
-- Sales/warranty seed
-- =============================================================

-- =====================================================
-- sale-warranty-seed.sql
-- Sales & Warranty Service
-- Persistent customer seed + resettable sample data
-- Uses the reserved demo Catalog variant IDs from inventory-seed.sql.
-- PostgreSQL
-- =====================================================

BEGIN;

-- =====================================================
-- PART A. PERSISTENT CUSTOMER SEED
-- This section is safe to rerun.
-- =====================================================

INSERT INTO customers (
    user_id,
    fullname,
    phone,
    address,
    email
)
SELECT
    v.user_id,
    v.fullname,
    v.phone,
    v.address,
    v.email
FROM (
    VALUES
        (1001, 'Nguyen Minh Anh', '0901234501',
         '12 Nguyen Trai, Nha Trang, Khanh Hoa',
         'minhanh.nguyen@example.com'),

        (1002, 'Tran Quoc Bao', '0901234502',
         '25 Le Loi, District 1, Ho Chi Minh City',
         'quocbao.tran@example.com'),

        (1003, 'Le Thu Ha', '0901234503',
         '18 Tran Phu, Hai Chau, Da Nang',
         'thuha.le@example.com'),

        (1004, 'Pham Gia Huy', '0901234504',
         '42 Hoang Dieu, Ba Dinh, Hanoi',
         'giahuy.pham@example.com'),

        (1005, 'Vo Ngoc Linh', '0901234505',
         '8 Cach Mang Thang 8, Can Tho',
         'ngoclinh.vo@example.com'),

        (1006, 'Dang Thanh Nam', '0901234506',
         '36 Phan Chu Trinh, Quy Nhon, Binh Dinh',
         'thanhnam.dang@example.com'),

        (1007, 'Bui Khanh Vy', '0901234507',
         '15 Nguyen Van Cu, Nha Trang, Khanh Hoa',
         'khanhvy.bui@example.com'),

        (1008, 'Hoang Duc Minh', '0901234508',
         '21 Vo Van Tan, District 3, Ho Chi Minh City',
         'ducminh.hoang@example.com'),

        (1009, 'Do Phuong Thao', '0901234509',
         '9 Bach Dang, Hai Chau, Da Nang',
         'phuongthao.do@example.com'),

        (1010, 'Nguyen Tuan Kiet', '0901234510',
         '55 Kim Ma, Ba Dinh, Hanoi',
         'tuankiet.nguyen@example.com')
) AS v(user_id, fullname, phone, address, email)
WHERE NOT EXISTS (
    SELECT 1
    FROM customers c
    WHERE c.email = v.email
);

-- =====================================================
-- PART B. RESET SAMPLE DATA ONLY
-- Sample orders are identified by their dedicated status.
-- Customer seed is never deleted.
-- =====================================================

-- Delete dependent records first to respect foreign keys.
DELETE FROM warranties
WHERE unit_id IN (
    SELECT pu.unit_id
    FROM product_units pu
    WHERE pu.serial_number LIKE 'SAMPLE-SW-%'
);

DELETE FROM product_units
WHERE serial_number LIKE 'SAMPLE-SW-%';

DELETE FROM payments
WHERE order_id IN (
    SELECT o.order_id
    FROM orders o
    WHERE o.status IN (
        'SAMPLE_COMPLETED',
        'SAMPLE_PAID',
        'SAMPLE_PENDING',
        'SAMPLE_CANCELLED'
    )
);

DELETE FROM order_items
WHERE order_id IN (
    SELECT o.order_id
    FROM orders o
    WHERE o.status IN (
        'SAMPLE_COMPLETED',
        'SAMPLE_PAID',
        'SAMPLE_PENDING',
        'SAMPLE_CANCELLED'
    )
);

DELETE FROM orders
WHERE status IN (
    'SAMPLE_COMPLETED',
    'SAMPLE_PAID',
    'SAMPLE_PENDING',
    'SAMPLE_CANCELLED'
);

-- =====================================================
-- PART C. SAMPLE ORDERS
-- Prices are illustrative VND values.
-- =====================================================

INSERT INTO orders (
    customer_id,
    created_by,
    total_amount,
    status,
    created_at
)
SELECT
    c.customer_id,
    v.created_by,
    v.total_amount,
    v.status,
    CURRENT_TIMESTAMP - v.days_ago * INTERVAL '1 day'
FROM (
    VALUES
        ('minhanh.nguyen@example.com', 2001,
         15000000.00::NUMERIC, 'SAMPLE_COMPLETED', 20),

        ('quocbao.tran@example.com', 2002,
         8500000.00::NUMERIC, 'SAMPLE_PAID', 5),

        ('thuha.le@example.com', 2003,
         4200000.00::NUMERIC, 'SAMPLE_PENDING', 0),

        ('giahuy.pham@example.com', 2001,
         12000000.00::NUMERIC, 'SAMPLE_CANCELLED', 10),

        ('ngoclinh.vo@example.com', 2004,
         22000000.00::NUMERIC, 'SAMPLE_COMPLETED', 45)
) AS v(email, created_by, total_amount, status, days_ago)
JOIN customers c
    ON c.email = v.email;

-- =====================================================
-- PART D. ORDER ITEMS
-- Sales stores Catalog variant IDs as cross-service references.
-- =====================================================

INSERT INTO order_items (
    order_id,
    variant_id,
    quantity,
    unit_price,
    subtotal
)
SELECT
    o.order_id,
    v.variant_id,
    v.quantity,
    v.unit_price,
    v.quantity * v.unit_price
FROM (
    VALUES
        ('minhanh.nguyen@example.com',
         900001, 1, 15000000.00::NUMERIC),

        ('quocbao.tran@example.com',
         900003, 1, 8500000.00::NUMERIC),

        ('thuha.le@example.com',
         900004, 1, 4200000.00::NUMERIC),

        ('giahuy.pham@example.com',
         900002, 1, 12000000.00::NUMERIC),

        ('ngoclinh.vo@example.com',
         900002, 1, 22000000.00::NUMERIC)
) AS v(email, variant_id, quantity, unit_price)
JOIN customers c
    ON c.email = v.email
JOIN orders o
    ON o.customer_id = c.customer_id
   AND o.status IN (
       'SAMPLE_COMPLETED',
       'SAMPLE_PAID',
       'SAMPLE_PENDING',
       'SAMPLE_CANCELLED'
   );

-- =====================================================
-- PART E. PAYMENTS
-- =====================================================

INSERT INTO payments (
    order_id,
    amount,
    method,
    status,
    paid_at
)
SELECT
    o.order_id,
    o.total_amount,
    v.method,
    v.payment_status,
    CASE
        WHEN v.payment_status = 'PAID'
        THEN o.created_at + INTERVAL '1 hour'
        ELSE NULL
    END
FROM (
    VALUES
        ('minhanh.nguyen@example.com',
         'BANK_TRANSFER', 'PAID', 'SAMPLE_COMPLETED'),

        ('quocbao.tran@example.com',
         'CREDIT_CARD', 'PAID', 'SAMPLE_PAID'),

        ('thuha.le@example.com',
         'BANK_TRANSFER', 'PENDING', 'SAMPLE_PENDING'),

        ('giahuy.pham@example.com',
         'CASH', 'CANCELLED', 'SAMPLE_CANCELLED'),

        ('ngoclinh.vo@example.com',
         'BANK_TRANSFER', 'PAID', 'SAMPLE_COMPLETED')
) AS v(email, method, payment_status, order_status)
JOIN customers c
    ON c.email = v.email
JOIN orders o
    ON o.customer_id = c.customer_id
   AND o.status = v.order_status;

-- =====================================================
-- PART F. PRODUCT UNITS
-- One physical product per unit row.
-- Only completed orders generate sold units.
-- =====================================================

INSERT INTO product_units (
    order_item_id,
    customer_id,
    serial_number,
    sold_at,
    status
)
SELECT
    oi.order_item_id,
    o.customer_id,
    'SAMPLE-SW-' || oi.order_item_id || '-' || n.seq,
    o.created_at,
    'SOLD'
FROM order_items oi
JOIN orders o
    ON o.order_id = oi.order_id
CROSS JOIN LATERAL
    generate_series(1, oi.quantity) AS n(seq)
WHERE o.status = 'SAMPLE_COMPLETED';

-- =====================================================
-- PART G. WARRANTIES
-- 24-month standard warranty for sample sold units.
-- =====================================================

INSERT INTO warranties (
    unit_id,
    type,
    start_date,
    end_date,
    status
)
SELECT
    pu.unit_id,
    'STANDARD',
    pu.sold_at,
    pu.sold_at + INTERVAL '24 months',
    'ACTIVE'
FROM product_units pu
WHERE pu.serial_number LIKE 'SAMPLE-SW-%';

COMMIT;

-- =============================================================
-- Repair seed
-- =============================================================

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

\echo 'RetailCare sample data loaded successfully.'

