package com.retailcare.inventory.entity;

import jakarta.persistence.*;

@Entity
@Table(name = "inventory_transactions")
public class InventoryTransactionEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "transaction_id")
    private Integer transactionId;

    @Column(name = "warehouse_id", nullable = false)
    private Integer warehouseId;

    @Column(name = "variant_id", nullable = false)
    private Integer variantId;

    @Column(nullable = false)
    private Integer quantity;

    @Column(nullable = false, length = 50)
    private String type;

    @Column(name = "created_by")
    private Integer createdBy;

    protected InventoryTransactionEntity() {
    }

    public InventoryTransactionEntity(Integer warehouseId, Integer variantId,
                                      Integer quantity, String type) {
        this.warehouseId = warehouseId;
        this.variantId = variantId;
        this.quantity = quantity;
        this.type = type;
    }

    public Integer getTransactionId() { return transactionId; }
    public Integer getWarehouseId() { return warehouseId; }
    public Integer getVariantId() { return variantId; }
    public Integer getQuantity() { return quantity; }
    public String getType() { return type; }
    public Integer getCreatedBy() { return createdBy; }
    public void setWarehouseId(Integer warehouseId) { this.warehouseId = warehouseId; }
    public void setVariantId(Integer variantId) { this.variantId = variantId; }
    public void setQuantity(Integer quantity) { this.quantity = quantity; }
    public void setType(String type) { this.type = type; }
    public void setCreatedBy(Integer createdBy) { this.createdBy = createdBy; }
}
