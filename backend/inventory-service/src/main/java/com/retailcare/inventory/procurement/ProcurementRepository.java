package com.retailcare.inventory.procurement;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

@Repository
public class ProcurementRepository {
    private final JdbcTemplate jdbc;

    public ProcurementRepository(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public List<Map<String, Object>> suppliers() { return jdbc.queryForList("SELECT supplier_id, name, phone, email, address, status FROM suppliers ORDER BY name, supplier_id"); }
    public List<Map<String, Object>> purchaseOrders() { return jdbc.queryForList("SELECT purchase_order_id, supplier_id, created_by, status, total_amount, (SELECT MIN(h.created_at) FROM receiving_history h WHERE h.po_id=p.purchase_order_id AND h.action='CREATE') AS created_at FROM purchase_orders p ORDER BY purchase_order_id DESC"); }
    public boolean supplierExists(int id) { return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM suppliers WHERE supplier_id = ?)", Boolean.class, id)); }
    public boolean variantExists(int id) { return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM product_variants WHERE variant_id = ?)", Boolean.class, id)); }
    public int createSupplier(String name, String phone, String email, String address) { return jdbc.queryForObject("INSERT INTO suppliers(name, phone, email, address, status) VALUES (?, ?, ?, ?, 'ACTIVE') RETURNING supplier_id", Integer.class, name, phone, email, address); }
    public int createOrder(int supplierId, Integer createdBy, BigDecimal total) { return jdbc.queryForObject("INSERT INTO purchase_orders(supplier_id, created_by, status, total_amount) VALUES (?, ?, 'DRAFT', ?) RETURNING purchase_order_id", Integer.class, supplierId, createdBy, total); }
    public boolean warehouseExists(int id) { return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM warehouses WHERE warehouse_id = ?)", Boolean.class, id)); }
    /** The receiving warehouse is kept on the CREATE entry of the order history, so purchase_orders needs no new column. */
    public void recordWarehouse(int orderId, Integer createdBy, int warehouseId) { jdbc.update("INSERT INTO receiving_history(po_id, actor_id, action, warehouse_id) VALUES (?, ?, 'CREATE', ?)", orderId, createdBy == null ? 0 : createdBy, warehouseId); }
    public void addItem(int orderId, int variantId, int quantity, BigDecimal unitPrice) { jdbc.update("INSERT INTO purchase_order_items(purchase_order_id, variant_id, quantity, unit_price) VALUES (?, ?, ?, ?)", orderId, variantId, quantity, unitPrice); }
}
