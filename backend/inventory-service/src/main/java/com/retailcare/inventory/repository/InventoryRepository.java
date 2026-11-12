package com.retailcare.inventory.repository;

import com.retailcare.inventory.entity.InventoryEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.stereotype.Repository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;

@Repository
public interface InventoryRepository extends JpaRepository<InventoryEntity, Integer> {
    List<InventoryEntity> findByWarehouseId(Integer warehouseId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<InventoryEntity> findFirstByWarehouseIdAndVariantIdOrderByInventoryId(
            Integer warehouseId, Integer variantId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select i from InventoryEntity i where i.inventoryId = :inventoryId")
    Optional<InventoryEntity> findByIdForUpdate(@Param("inventoryId") Integer inventoryId);
}
