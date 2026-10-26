package com.retailcare.repair.repairrecord;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface RepairHistoryRepository extends JpaRepository<RepairHistory, Long> {

    List<RepairHistory> findByRepairRecordRepairIdOrderByCreatedAtAscHistoryIdAsc(Long repairId);
}
