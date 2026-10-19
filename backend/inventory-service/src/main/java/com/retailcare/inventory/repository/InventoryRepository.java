package com.retailcare.inventory.repository;

import com.retailcare.inventory.entity.InventoryEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface InventoryRepository extends JpaRepository<InventoryEntity, Integer> {
    // Hàm này tự động sinh ra câu lệnh: SELECT * FROM inventory WHERE warehouse_id = ?
    List<InventoryEntity> findByWarehouseId(Integer warehouseId);
}