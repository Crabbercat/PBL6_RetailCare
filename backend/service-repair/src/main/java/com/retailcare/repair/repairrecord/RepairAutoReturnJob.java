package com.retailcare.repair.repairrecord;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * Periodically auto-confirms COMPLETED repairs whose customer has not confirmed receipt within the configured window.
 */
@Slf4j
@Component
public class RepairAutoReturnJob {

    private final RepairRecordService repairRecordService;
    private final boolean enabled;
    private final long afterHours;

    public RepairAutoReturnJob(RepairRecordService repairRecordService,
                               @Value("${repair.auto-return.enabled:true}") boolean enabled,
                               @Value("${repair.auto-return.after-hours:24}") long afterHours) {
        this.repairRecordService = repairRecordService;
        this.enabled = enabled;
        this.afterHours = afterHours;
    }

    @Scheduled(fixedDelayString = "${repair.auto-return.check-interval-ms:300000}")
    public void run() {
        if (!enabled || afterHours <= 0) return;
        int count = repairRecordService.autoConfirmOverdueReturns(Duration.ofHours(afterHours));
        if (count > 0) {
            log.info("Auto-confirmed {} overdue COMPLETED repair(s) as RETURNED after {}h", count, afterHours);
        }
    }
}
