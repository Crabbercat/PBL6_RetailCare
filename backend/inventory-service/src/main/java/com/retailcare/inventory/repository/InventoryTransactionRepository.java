package com.retailcare.inventory.repository;

import com.retailcare.inventory.entity.InventoryTransactionEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface InventoryTransactionRepository
        extends JpaRepository<InventoryTransactionEntity, Integer> {
    java.util.Optional<InventoryTransactionEntity> findByIdempotencyKey(String idempotencyKey);
}
