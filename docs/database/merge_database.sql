-- ==========================================
-- 1. IDENTITY SERVICE / USER
-- ==========================================
CREATE TABLE users (
    user_id SERIAL PRIMARY KEY,
    role_id INT,
    username VARCHAR(255),
    email VARCHAR(255),
    password_hash VARCHAR(255),
    status VARCHAR(50),
    created_at TIMESTAMP
);

CREATE TABLE roles (
    role_id SERIAL PRIMARY KEY,
    role_name VARCHAR(100),
    description VARCHAR(255)
);

CREATE TABLE permissions (
    permission_id SERIAL PRIMARY KEY,
    permission_name VARCHAR(100)
);

CREATE TABLE role_permissions (
    role_id INT,
    permission_id INT,
    PRIMARY KEY (role_id, permission_id)
);

-- ==========================================
-- 2. CATALOG SERVICE / PRODUCT
-- ==========================================
CREATE TABLE categories (
    category_id SERIAL PRIMARY KEY,
    parent_id INT,
    category_name VARCHAR(255),
    description TEXT
);

CREATE TABLE products (
    product_id SERIAL PRIMARY KEY,
    category_id INT,
    product_name VARCHAR(255),
    description TEXT,
    created_at TIMESTAMP
);

CREATE TABLE product_variants (
    variant_id SERIAL PRIMARY KEY,
    product_id INT,
    sku VARCHAR(100),
    specifications TEXT,
    image_url VARCHAR(255)
);

CREATE TABLE product_prices (
    price_id SERIAL PRIMARY KEY,
    variant_id INT,
    price DECIMAL(12,2),
    effective_date TIMESTAMP
);

-- ==========================================
-- 3. CUSTOMER SERVICE
-- ==========================================
CREATE TABLE customers (
    customer_id SERIAL PRIMARY KEY,
    full_name VARCHAR(255),
    phone VARCHAR(50),
    email VARCHAR(255),
    created_at TIMESTAMP
);

-- ==========================================
-- 4. SALES SERVICE / ORDER
-- ==========================================
CREATE TABLE orders (
    order_id SERIAL PRIMARY KEY,
    customer_id INT,
    created_by INT,
    status VARCHAR(50),
    total_amount DECIMAL(12,2),
    created_at TIMESTAMP
);

CREATE TABLE order_items (
    order_item_id SERIAL PRIMARY KEY,
    order_id INT,
    quantity INT,
    unit_price DECIMAL(12,2)
);

CREATE TABLE payments (
    payment_id SERIAL PRIMARY KEY,
    order_id INT,
    amount DECIMAL(12,2),
    payment_method VARCHAR(100),
    payment_status VARCHAR(50),
    created_at TIMESTAMP
);

CREATE TABLE product_units (
    unit_id SERIAL PRIMARY KEY, -- Mã thiết bị
    variant_id INT, -- Loại sản phẩm
    order_item_id INT, -- Chi tiết đơn hàng
    serial_number VARCHAR(100) UNIQUE NOT NULL, -- Mã định danh thiết bị Serial/IMEI
    sold_at TIMESTAMP NOT NULL, -- Thời điểm bán
    status VARCHAR(30) NOT NULL -- 'sold', 'returned', 'repairing'...
);

-- ==========================================
-- 5. INVENTORY SERVICE
-- ==========================================
CREATE TABLE warehouses (
    warehouse_id SERIAL PRIMARY KEY,
    warehouse_name VARCHAR(255),
    location VARCHAR(255)
);

CREATE TABLE inventory (
    inventory_id SERIAL PRIMARY KEY,
    warehouse_id INT,
    variant_id INT,
    stock_quantity INT
);

CREATE TABLE inventory_transactions (
    transaction_id SERIAL PRIMARY KEY,
    warehouse_id INT,
    variant_id INT,
    created_by INT,
    transaction_type VARCHAR(50),
    quantity INT,
    created_at TIMESTAMP
);

-- ==========================================
-- 6. REPAIR & WARRANTY SERVICE
-- ==========================================
CREATE TABLE service_requests (
    request_id SERIAL PRIMARY KEY,
    customer_id INT,
    created_by INT,
    status VARCHAR(50),
    created_at TIMESTAMP
);

CREATE TABLE service_request_items (
    item_id SERIAL PRIMARY KEY,
    request_id INT,
    variant_id INT,
    unit_id INT, -- Tham chiếu cụ thể đến Serial/IMEI nếu có
    issue_description TEXT
);

CREATE TABLE repair_records (
    repair_id SERIAL PRIMARY KEY,
    item_id INT,
    technician_id INT,
    repair_status VARCHAR(50),
    estimated_cost DECIMAL(12,2),
    started_at TIMESTAMP,
    completed_at TIMESTAMP
);

CREATE TABLE warranties (
    warranty_id SERIAL PRIMARY KEY,
    item_id INT,
    warranty_type VARCHAR(100),
    end_date TIMESTAMP
);

CREATE TABLE repair_history (
    history_id SERIAL PRIMARY KEY,
    repair_id INT,
    updated_by INT,
    note TEXT,
    created_at TIMESTAMP
);

-- ==========================================
-- 7. PROCUREMENT SERVICE
-- ==========================================
CREATE TABLE suppliers (
    supplier_id SERIAL PRIMARY KEY,
    supplier_name VARCHAR(255),
    contact_info VARCHAR(255),
    address TEXT
);

CREATE TABLE purchase_orders (
    purchase_order_id SERIAL PRIMARY KEY,
    supplier_id INT,
    created_by INT,
    status VARCHAR(50),
    total_amount DECIMAL(12,2),
    created_at TIMESTAMP
);

CREATE TABLE purchase_order_items (
    item_id SERIAL PRIMARY KEY,
    purchase_order_id INT,
    variant_id INT,
    quantity INT,
    cost_price DECIMAL(12,2)
);

-- ==========================================
-- 8. NOTIFICATION SERVICE
-- ==========================================
CREATE TABLE notifications (
    notification_id SERIAL PRIMARY KEY,
    user_id INT,
    message TEXT,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP
);

-- ==========================================
-- RELATIONSHIPS (FOREIGN KEYS)
-- ==========================================

-- Identity
ALTER TABLE users ADD FOREIGN KEY (role_id) REFERENCES roles (role_id);
ALTER TABLE role_permissions ADD FOREIGN KEY (role_id) REFERENCES roles (role_id);
ALTER TABLE role_permissions ADD FOREIGN KEY (permission_id) REFERENCES permissions (permission_id);

-- Catalog
ALTER TABLE categories ADD FOREIGN KEY (parent_id) REFERENCES categories (category_id);
ALTER TABLE products ADD FOREIGN KEY (category_id) REFERENCES categories (category_id);
ALTER TABLE product_variants ADD FOREIGN KEY (product_id) REFERENCES products (product_id);
ALTER TABLE product_prices ADD FOREIGN KEY (variant_id) REFERENCES product_variants (variant_id);

-- Sales
ALTER TABLE orders ADD FOREIGN KEY (customer_id) REFERENCES customers (customer_id);
ALTER TABLE orders ADD FOREIGN KEY (created_by) REFERENCES users (user_id);
ALTER TABLE order_items ADD FOREIGN KEY (order_id) REFERENCES orders (order_id);
ALTER TABLE payments ADD FOREIGN KEY (order_id) REFERENCES orders (order_id);
ALTER TABLE product_units ADD FOREIGN KEY (variant_id) REFERENCES product_variants (variant_id);
ALTER TABLE product_units ADD FOREIGN KEY (order_item_id) REFERENCES order_items (order_item_id);

-- Inventory
ALTER TABLE inventory ADD FOREIGN KEY (warehouse_id) REFERENCES warehouses (warehouse_id);
ALTER TABLE inventory ADD FOREIGN KEY (variant_id) REFERENCES product_variants (variant_id);
ALTER TABLE inventory_transactions ADD FOREIGN KEY (warehouse_id) REFERENCES warehouses (warehouse_id);
ALTER TABLE inventory_transactions ADD FOREIGN KEY (variant_id) REFERENCES product_variants (variant_id);
ALTER TABLE inventory_transactions ADD FOREIGN KEY (created_by) REFERENCES users (user_id);

-- Repair & Warranty
ALTER TABLE service_requests ADD FOREIGN KEY (customer_id) REFERENCES customers (customer_id);
ALTER TABLE service_requests ADD FOREIGN KEY (created_by) REFERENCES users (user_id);
ALTER TABLE service_request_items ADD FOREIGN KEY (request_id) REFERENCES service_requests (request_id);
ALTER TABLE service_request_items ADD FOREIGN KEY (variant_id) REFERENCES product_variants (variant_id);
ALTER TABLE service_request_items ADD FOREIGN KEY (unit_id) REFERENCES product_units (unit_id);
ALTER TABLE repair_records ADD FOREIGN KEY (item_id) REFERENCES service_request_items (item_id);
ALTER TABLE repair_records ADD FOREIGN KEY (technician_id) REFERENCES users (user_id);
ALTER TABLE warranties ADD FOREIGN KEY (item_id) REFERENCES service_request_items (item_id);
ALTER TABLE repair_history ADD FOREIGN KEY (repair_id) REFERENCES repair_records (repair_id);
ALTER TABLE repair_history ADD FOREIGN KEY (updated_by) REFERENCES users (user_id);

-- Procurement
ALTER TABLE purchase_orders ADD FOREIGN KEY (supplier_id) REFERENCES suppliers (supplier_id);
ALTER TABLE purchase_orders ADD FOREIGN KEY (created_by) REFERENCES users (user_id);
ALTER TABLE purchase_order_items ADD FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders (purchase_order_id);
ALTER TABLE purchase_order_items ADD FOREIGN KEY (variant_id) REFERENCES product_variants (variant_id);

-- Notification
ALTER TABLE notifications ADD FOREIGN KEY (user_id) REFERENCES users (user_id);