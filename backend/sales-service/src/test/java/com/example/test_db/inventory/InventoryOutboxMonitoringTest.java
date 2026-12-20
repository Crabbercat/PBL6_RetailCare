package com.example.test_db.inventory;

import static org.assertj.core.api.Assertions.assertThat;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

class InventoryOutboxMonitoringTest {
    @Test
    void snapshotAndMetricsExposeRetryAndStaleFailure() {
        var datasource = new DriverManagerDataSource("jdbc:h2:mem:outbox_monitoring;DB_CLOSE_DELAY=-1", "sa", "");
        var jdbc = new JdbcTemplate(datasource);
        jdbc.execute("DROP TABLE IF EXISTS inventory_operations");
        jdbc.execute("CREATE TABLE inventory_operations (operation_id BIGINT PRIMARY KEY, order_id INT, "
                + "case_id INT, status VARCHAR(20), attempts INT, last_error VARCHAR(1000), updated_at TIMESTAMP)");
        jdbc.update("INSERT INTO inventory_operations VALUES (1, 21, 31, 'FAILED', 3, 'rejected', "
                + "DATEADD('SECOND', -120, CURRENT_TIMESTAMP))");
        jdbc.update("INSERT INTO inventory_operations VALUES (2, 22, NULL, 'RETRY', 2, 'timeout', CURRENT_TIMESTAMP)");
        var registry = new SimpleMeterRegistry();
        var monitoring = new InventoryOutboxMonitoring(jdbc, registry, 60);

        var snapshot = monitoring.snapshot();
        assertThat(snapshot.retryAttempts()).isEqualTo(3);
        assertThat(snapshot.staleFailed()).extracting(InventoryOutboxMonitoring.FailedOperation::operationId)
                .containsExactly(1L);
        assertThat(snapshot.statuses()).filteredOn(s -> s.status().equals("FAILED"))
                .extracting(InventoryOutboxMonitoring.StatusCount::count).containsExactly(1L);
        assertThat(registry.get("retailcare.outbox.failed.stale").gauge().value()).isEqualTo(1);
        assertThat(registry.get("retailcare.outbox.retry.attempts").gauge().value()).isEqualTo(3);

        monitoring.alertOnStaleFailures();
        jdbc.update("UPDATE inventory_operations SET status = 'SUCCEEDED' WHERE operation_id = 1");
        assertThat(monitoring.snapshot().staleFailed()).isEmpty();
        assertThat(registry.get("retailcare.outbox.failed.stale").gauge().value()).isZero();
    }
}
