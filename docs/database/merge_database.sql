-- =====================================================
-- 1. IDENTITY SERVICE
-- =====================================================

CREATE TABLE roles (
    role_id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT
);


CREATE TABLE permissions (
    permission_id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL
);


CREATE TABLE users (
    user_id SERIAL PRIMARY KEY,
    role_id INT,
    username VARCHAR(100) UNIQUE NOT NULL,
    fullname VARCHAR(150),
    email VARCHAR(150) UNIQUE,
    password_hash TEXT NOT NULL,
    status VARCHAR(50),

    CONSTRAINT fk_users_role
        FOREIGN KEY (role_id)
        REFERENCES roles(role_id)
);


CREATE TABLE role_permissions (
    role_id INT,
    permission_id INT,

    PRIMARY KEY(role_id, permission_id),

    CONSTRAINT fk_role_permission_role
        FOREIGN KEY(role_id)
        REFERENCES roles(role_id)
        ON DELETE CASCADE,

    CONSTRAINT fk_role_permission_permission
        FOREIGN KEY(permission_id)
        REFERENCES permissions(permission_id)
        ON DELETE CASCADE
);



-- =====================================================
-- 2. CATALOG SERVICE
-- =====================================================

CREATE TABLE categories (

    category_id SERIAL PRIMARY KEY,

    parent_id INT,

    name VARCHAR(150) NOT NULL,

    description TEXT,


    CONSTRAINT fk_category_parent
        FOREIGN KEY(parent_id)
        REFERENCES categories(category_id)
);



CREATE TABLE products (

    product_id SERIAL PRIMARY KEY,

    category_id INT,

    name VARCHAR(200) NOT NULL,

    brand VARCHAR(100),

    description TEXT,

    status VARCHAR(50),


    CONSTRAINT fk_product_category
        FOREIGN KEY(category_id)
        REFERENCES categories(category_id)
);



CREATE TABLE product_variants (

    variant_id SERIAL PRIMARY KEY,

    product_id INT NOT NULL,

    sku VARCHAR(100) UNIQUE,

    name VARCHAR(200),

    specifications TEXT,

    status VARCHAR(50),

    image_url TEXT,


    CONSTRAINT fk_variant_product
        FOREIGN KEY(product_id)
        REFERENCES products(product_id)
);



CREATE TABLE product_prices (

    price_id SERIAL PRIMARY KEY,

    variant_id INT NOT NULL,

    price NUMERIC(12,2),

    start_at TIMESTAMP,

    end_at TIMESTAMP,


    CONSTRAINT fk_price_variant
        FOREIGN KEY(variant_id)
        REFERENCES product_variants(variant_id)
);



-- =====================================================
-- 3. CUSTOMER SERVICE
-- =====================================================

CREATE TABLE customers (

    customer_id SERIAL PRIMARY KEY,

    user_id INT,

    fullname VARCHAR(150),

    phone VARCHAR(20),

    address TEXT,

    email VARCHAR(150),


    CONSTRAINT fk_customer_user
        FOREIGN KEY(user_id)
        REFERENCES users(user_id)
);



-- =====================================================
-- 4. SALES & WARRANTY SERVICE
-- =====================================================


CREATE TABLE orders (

    order_id SERIAL PRIMARY KEY,

    customer_id INT,

    created_by INT,

    total_amount NUMERIC(12,2),

    status VARCHAR(50),


    CONSTRAINT fk_order_customer
        FOREIGN KEY(customer_id)
        REFERENCES customers(customer_id),


    CONSTRAINT fk_order_creator
        FOREIGN KEY(created_by)
        REFERENCES users(user_id)
);



CREATE TABLE order_items (

    order_item_id SERIAL PRIMARY KEY,

    order_id INT NOT NULL,

    variant_id INT NOT NULL,

    quantity INT,

    unit_price NUMERIC(12,2),

    subtotal NUMERIC(12,2),


    CONSTRAINT fk_order_item_order
        FOREIGN KEY(order_id)
        REFERENCES orders(order_id),


    CONSTRAINT fk_order_item_variant
        FOREIGN KEY(variant_id)
        REFERENCES product_variants(variant_id)
);



CREATE TABLE payments (

    payment_id SERIAL PRIMARY KEY,

    order_id INT NOT NULL,

    amount NUMERIC(12,2),

    method VARCHAR(50),

    status VARCHAR(50),

    paid_at TIMESTAMP,


    CONSTRAINT fk_payment_order
        FOREIGN KEY(order_id)
        REFERENCES orders(order_id)
);



-- Thiết bị thật (Serial / IMEI)

CREATE TABLE product_units (

    unit_id SERIAL PRIMARY KEY,

    order_item_id INT NOT NULL,

    customer_id INT,

    serial_number VARCHAR(100) UNIQUE NOT NULL,

    sold_at TIMESTAMP,

    status VARCHAR(50),


    CONSTRAINT fk_unit_order_item
        FOREIGN KEY(order_item_id)
        REFERENCES order_items(order_item_id),


    CONSTRAINT fk_unit_customer
        FOREIGN KEY(customer_id)
        REFERENCES customers(customer_id)
);



CREATE TABLE warranties (

    warranty_id SERIAL PRIMARY KEY,

    unit_id INT NOT NULL,

    type VARCHAR(50),

    start_date TIMESTAMP,

    end_date TIMESTAMP,

    status VARCHAR(50),


    CONSTRAINT fk_warranty_unit
        FOREIGN KEY(unit_id)
        REFERENCES product_units(unit_id)
);



-- =====================================================
-- 5. INVENTORY SERVICE
-- =====================================================


CREATE TABLE warehouses (

    warehouse_id SERIAL PRIMARY KEY,

    name VARCHAR(150),

    address TEXT,

    status VARCHAR(50)
);



CREATE TABLE inventory (

    inventory_id SERIAL PRIMARY KEY,

    warehouse_id INT,

    variant_id INT,

    quantity INT,

    updated_at TIMESTAMP,


    CONSTRAINT fk_inventory_warehouse
        FOREIGN KEY(warehouse_id)
        REFERENCES warehouses(warehouse_id),


    CONSTRAINT fk_inventory_variant
        FOREIGN KEY(variant_id)
        REFERENCES product_variants(variant_id)
);



CREATE TABLE inventory_transactions (

    transaction_id SERIAL PRIMARY KEY,

    warehouse_id INT,

    variant_id INT,

    quantity INT,

    type VARCHAR(50),

    created_by INT,


    CONSTRAINT fk_transaction_warehouse
        FOREIGN KEY(warehouse_id)
        REFERENCES warehouses(warehouse_id),


    CONSTRAINT fk_transaction_variant
        FOREIGN KEY(variant_id)
        REFERENCES product_variants(variant_id),


    CONSTRAINT fk_transaction_user
        FOREIGN KEY(created_by)
        REFERENCES users(user_id)
);



-- =====================================================
-- 6. REPAIR SERVICE
-- =====================================================


CREATE TABLE service_requests (

    request_id SERIAL PRIMARY KEY,

    customer_id INT,

    created_by INT,

    type VARCHAR(50),

    description TEXT,

    status VARCHAR(50),


    CONSTRAINT fk_request_customer
        FOREIGN KEY(customer_id)
        REFERENCES customers(customer_id),


    CONSTRAINT fk_request_creator
        FOREIGN KEY(created_by)
        REFERENCES users(user_id)
);



CREATE TABLE service_request_items (

    item_id SERIAL PRIMARY KEY,

    request_id INT,

    variant_id INT,

    condition TEXT,


    CONSTRAINT fk_request_item_request
        FOREIGN KEY(request_id)
        REFERENCES service_requests(request_id),


    CONSTRAINT fk_request_item_variant
        FOREIGN KEY(variant_id)
        REFERENCES product_variants(variant_id)
);



CREATE TABLE repair_records (

    repair_id SERIAL PRIMARY KEY,

    item_id INT,

    technician_id INT,

    diagnosis TEXT,

    repair_result TEXT,

    cost NUMERIC(12,2),

    status VARCHAR(50),

    completed_at TIMESTAMP,


    CONSTRAINT fk_repair_item
        FOREIGN KEY(item_id)
        REFERENCES service_request_items(item_id),


    CONSTRAINT fk_repair_technician
        FOREIGN KEY(technician_id)
        REFERENCES users(user_id)
);



CREATE TABLE repair_history (

    history_id SERIAL PRIMARY KEY,

    repair_id INT,

    updated_by INT,

    status VARCHAR(50),

    note TEXT,


    CONSTRAINT fk_history_repair
        FOREIGN KEY(repair_id)
        REFERENCES repair_records(repair_id),


    CONSTRAINT fk_history_user
        FOREIGN KEY(updated_by)
        REFERENCES users(user_id)
);



-- =====================================================
-- 7. PROCUREMENT SERVICE
-- =====================================================


CREATE TABLE suppliers (

    supplier_id SERIAL PRIMARY KEY,

    name VARCHAR(150),

    phone VARCHAR(20),

    email VARCHAR(150),

    address TEXT,

    status VARCHAR(50)
);



CREATE TABLE purchase_orders (

    purchase_order_id SERIAL PRIMARY KEY,

    supplier_id INT,

    created_by INT,

    status VARCHAR(50),

    total_amount NUMERIC(12,2),


    CONSTRAINT fk_purchase_supplier
        FOREIGN KEY(supplier_id)
        REFERENCES suppliers(supplier_id),


    CONSTRAINT fk_purchase_creator
        FOREIGN KEY(created_by)
        REFERENCES users(user_id)
);



CREATE TABLE purchase_order_items (

    item_id SERIAL PRIMARY KEY,

    purchase_order_id INT,

    variant_id INT,

    quantity INT,

    unit_price NUMERIC(12,2),


    CONSTRAINT fk_purchase_item_order
        FOREIGN KEY(purchase_order_id)
        REFERENCES purchase_orders(purchase_order_id),


    CONSTRAINT fk_purchase_item_variant
        FOREIGN KEY(variant_id)
        REFERENCES product_variants(variant_id)
);



-- =====================================================
-- 8. NOTIFICATION SERVICE
-- =====================================================


CREATE TABLE notifications (

    notification_id SERIAL PRIMARY KEY,

    user_id INT,

    title VARCHAR(200),

    content TEXT,

    type VARCHAR(50),

    is_read BOOLEAN DEFAULT FALSE,


    CONSTRAINT fk_notification_user
        FOREIGN KEY(user_id)
        REFERENCES users(user_id)
);