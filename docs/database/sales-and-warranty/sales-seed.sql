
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
