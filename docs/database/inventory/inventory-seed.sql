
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
