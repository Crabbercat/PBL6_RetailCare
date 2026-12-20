-- ==========================================
-- 2. CATALOG SERVICE
-- ==========================================

CREATE TABLE categories (
  category_id  INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  parent_id    INT,
  name         VARCHAR(255),
  description  TEXT
);

CREATE TABLE products (
  product_id   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  category_id  INT,
  name         VARCHAR(255),
  brand        VARCHAR(255),
  description  TEXT,
  status       VARCHAR(50)
);

CREATE TABLE product_variants (
  variant_id      INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id      INT,
  sku             VARCHAR(100),
  name            VARCHAR(255),
  specifications  TEXT,
  status          VARCHAR(50),
  image_url       VARCHAR(500)
);

CREATE TABLE product_prices (
  price_id    INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  variant_id  INT,
  price       NUMERIC(15,2),
  start_at    TIMESTAMP,
  end_at      TIMESTAMP
);


-- ==========================================
-- 5. INVENTORY SERVICE
-- ==========================================

CREATE TABLE warehouses (
  warehouse_id  INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          VARCHAR(255),
  address       VARCHAR(500),
  status        VARCHAR(50)
);

CREATE TABLE inventory (
  inventory_id  INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  warehouse_id  INT,
  variant_id    INT,
  quantity      INT,
  updated_at    TIMESTAMP
);

CREATE TABLE inventory_transactions (
  transaction_id  INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  warehouse_id    INT,
  variant_id      INT,
  quantity        INT,
  type            VARCHAR(50),
  created_by      INT,
  idempotency_key VARCHAR(150)
);
CREATE UNIQUE INDEX ux_inventory_transactions_idempotency
  ON inventory_transactions (idempotency_key);

CREATE TABLE inventory_reservations (
  reservation_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id      INT NOT NULL,
  warehouse_id  INT NOT NULL,
  variant_id    INT NOT NULL,
  quantity      INT NOT NULL CHECK (quantity > 0),
  status        VARCHAR(20) NOT NULL,
  expires_at    TIMESTAMP NOT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  released_at   TIMESTAMP
);

CREATE INDEX idx_inventory_reservation_lookup
  ON inventory_reservations (warehouse_id, variant_id, status, expires_at);

ALTER TABLE inventory_transactions
  ADD COLUMN order_id INT;


-- ==========================================
-- 7. PROCUREMENT SERVICE
-- ==========================================

CREATE TABLE suppliers (
  supplier_id  INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name         VARCHAR(255),
  phone        VARCHAR(50),
  email        VARCHAR(255),
  address      TEXT,
  status       VARCHAR(50)
);

CREATE TABLE purchase_orders (
  purchase_order_id  INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  supplier_id        INT,
  created_by         INT,
  status             VARCHAR(50),
  total_amount       NUMERIC(15,2)
);

CREATE TABLE purchase_order_items (
  item_id            INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  purchase_order_id  INT,
  variant_id         INT,
  quantity           INT,
  unit_price         NUMERIC(15,2)
);


-- =====================================================
-- FOREIGN KEY RELATIONSHIPS
-- =====================================================

-- -------- Catalog --------
ALTER TABLE categories
  ADD CONSTRAINT fk_categories_parent
  FOREIGN KEY (parent_id) REFERENCES categories (category_id);

ALTER TABLE products
  ADD CONSTRAINT fk_products_category
  FOREIGN KEY (category_id) REFERENCES categories (category_id);

ALTER TABLE product_variants
  ADD CONSTRAINT fk_variants_product
  FOREIGN KEY (product_id) REFERENCES products (product_id);

ALTER TABLE product_prices
  ADD CONSTRAINT fk_prices_variant
  FOREIGN KEY (variant_id) REFERENCES product_variants (variant_id);

-- -------- Inventory --------
ALTER TABLE inventory
  ADD CONSTRAINT fk_inventory_warehouse
  FOREIGN KEY (warehouse_id) REFERENCES warehouses (warehouse_id);

ALTER TABLE inventory
  ADD CONSTRAINT fk_inventory_variant
  FOREIGN KEY (variant_id) REFERENCES product_variants (variant_id);

ALTER TABLE inventory_transactions
  ADD CONSTRAINT fk_invtrans_warehouse
  FOREIGN KEY (warehouse_id) REFERENCES warehouses (warehouse_id);

ALTER TABLE inventory_transactions
  ADD CONSTRAINT fk_invtrans_variant
  FOREIGN KEY (variant_id) REFERENCES product_variants (variant_id);

-- -------- Procurement --------
ALTER TABLE purchase_orders
  ADD CONSTRAINT fk_po_supplier
  FOREIGN KEY (supplier_id) REFERENCES suppliers (supplier_id);

ALTER TABLE purchase_order_items
  ADD CONSTRAINT fk_poi_order
  FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders (purchase_order_id);

ALTER TABLE purchase_order_items
  ADD CONSTRAINT fk_poi_variant
  FOREIGN KEY (variant_id) REFERENCES product_variants (variant_id);
