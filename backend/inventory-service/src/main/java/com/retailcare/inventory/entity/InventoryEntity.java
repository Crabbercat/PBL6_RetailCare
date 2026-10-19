package com.retailcare.inventory.entity;

import jakarta.persistence.*;

@Entity
@Table(name = "inventory") // Tên bảng phải khớp 100% với pgAdmin
public class InventoryEntity {
    
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "inventory_id")
    private Integer inventoryId;

    @Column(name = "warehouse_id")
    private Integer warehouseId;

    @Column(name = "variant_id")
    private Integer variantId;

    @Column(name = "quantity")
    private Integer quantity;

    // Các hàm Getter và Setter để lấy/nhập dữ liệu
    public Integer getInventoryId() { return inventoryId; }
    public void setInventoryId(Integer inventoryId) { this.inventoryId = inventoryId; }
    
    public Integer getWarehouseId() { return warehouseId; }
    public void setWarehouseId(Integer warehouseId) { this.warehouseId = warehouseId; }
    
    public Integer getVariantId() { return variantId; }
    public void setVariantId(Integer variantId) { this.variantId = variantId; }
    
    public Integer getQuantity() { return quantity; }
    public void setQuantity(Integer quantity) { this.quantity = quantity; }
}