package com.retailcare.repair.payment;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface RepairPaymentRepository extends JpaRepository<RepairPayment, Long> {
    List<RepairPayment> findByRepairRecordRepairIdOrderByCreatedAtAsc(Long repairId);
    Optional<RepairPayment> findByRepairRecordRepairIdAndIdempotencyKey(Long repairId, String idempotencyKey);
}
