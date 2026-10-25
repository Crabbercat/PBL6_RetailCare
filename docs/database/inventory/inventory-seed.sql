
-- =====================================================
-- inventory-seed.sql
-- Inventory Service persistent seed
-- Requires Catalog Service seed to be available.
-- PostgreSQL
-- =====================================================

BEGIN;

-- -----------------------------------------------------
-- 1. Warehouses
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
-- 2. Opening inventory
-- variant_id values are resolved using Catalog SKU.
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
-- 3. Opening stock transactions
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

COMMIT;
