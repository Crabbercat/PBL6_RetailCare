package com.retailcare.repair.repairrecord;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface RepairRecordRepository extends JpaRepository<RepairRecord, Long> {

    /** SELECT ... FOR UPDATE: a concurrent update of the same record waits, then sees the committed status. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<RepairRecord> findLockedByRepairId(Long repairId);

    List<RepairRecord> findByStatusInAndHandedOverAtBefore(Collection<RepairStatus> statuses, OffsetDateTime cutoff);
}
