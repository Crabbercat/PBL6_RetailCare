package com.example.test_db.inventory;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;

@Component
public class InventoryOutboxMonitoring {
    private static final Logger log = LoggerFactory.getLogger(InventoryOutboxMonitoring.class);
    private static final List<String> STATUSES = List.of("PENDING", "PROCESSING", "RETRY", "FAILED", "SUCCEEDED");

    private final JdbcTemplate jdbc;
    private final int staleFailedSeconds;
    private final Set<Long> alertedIds = ConcurrentHashMap.newKeySet();

    public InventoryOutboxMonitoring(JdbcTemplate jdbc, MeterRegistry registry,
            @Value("${inventory.outbox.failed-alert-seconds:900}") int staleFailedSeconds) {
        if (staleFailedSeconds < 1) throw new IllegalArgumentException("failed-alert-seconds must be positive");
        this.jdbc = jdbc;
        this.staleFailedSeconds = staleFailedSeconds;
        for (String status : STATUSES) {
            Gauge.builder("retailcare.outbox.operations", () -> count(status))
                    .tag("status", status).register(registry);
        }
        Gauge.builder("retailcare.outbox.retry.attempts", this::retryAttempts).register(registry);
        Gauge.builder("retailcare.outbox.failed.stale", () -> staleFailed().size()).register(registry);
    }

    public Snapshot snapshot() {
        return new Snapshot(STATUSES.stream().map(status -> new StatusCount(status, count(status))).toList(),
                retryAttempts(), staleFailedSeconds, staleFailed());
    }

    @Scheduled(fixedDelayString = "${inventory.outbox.monitor-interval-ms:60000}")
    public void alertOnStaleFailures() {
        var failed = staleFailed();
        Set<Long> current = ConcurrentHashMap.newKeySet();
        for (var operation : failed) {
            current.add(operation.operationId());
            if (alertedIds.add(operation.operationId())) {
                log.error("OUTBOX_FAILED_STALE operation_id={} order_id={} case_id={} attempts={} last_error={}",
                        operation.operationId(), operation.orderId(), operation.caseId(),
                        operation.attempts(), operation.lastError());
            }
        }
        alertedIds.retainAll(current);
    }

    private long count(String status) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM inventory_operations WHERE status = ?", Long.class, status);
    }

    private long retryAttempts() {
        return jdbc.queryForObject(
                "SELECT COALESCE(SUM(CASE WHEN attempts > 1 THEN attempts - 1 ELSE 0 END), 0) FROM inventory_operations",
                Long.class);
    }

    private List<FailedOperation> staleFailed() {
        return jdbc.query("SELECT operation_id, order_id, case_id, attempts, last_error, updated_at " +
                        "FROM inventory_operations WHERE status = 'FAILED' AND updated_at < ? ORDER BY updated_at",
                (rs, rowNum) -> new FailedOperation(rs.getLong("operation_id"), rs.getInt("order_id"),
                        (Integer) rs.getObject("case_id"), rs.getInt("attempts"),
                        rs.getString("last_error"), rs.getTimestamp("updated_at").toLocalDateTime()),
                Timestamp.valueOf(LocalDateTime.now().minusSeconds(staleFailedSeconds)));
    }

    public record Snapshot(List<StatusCount> statuses, long retryAttempts, int staleFailedSeconds,
                           List<FailedOperation> staleFailed) { }
    public record StatusCount(String status, long count) { }
    public record FailedOperation(long operationId, int orderId, Integer caseId, int attempts,
                                  String lastError, LocalDateTime updatedAt) { }
}
