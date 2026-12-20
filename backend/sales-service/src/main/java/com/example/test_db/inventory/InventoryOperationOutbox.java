package com.example.test_db.inventory;

import java.time.LocalDateTime;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.example.test_db.dto.InventoryOperationResponse;
import com.example.test_db.dto.OrderItemRequest;

@Component
@EnableScheduling
public class InventoryOperationOutbox {
    private static final Logger logger = LoggerFactory.getLogger(InventoryOperationOutbox.class);
    private static final int BATCH_SIZE = 10;
    private static final int MAX_RETRY_SECONDS = 300;
    private static final int LEASE_SECONDS = 60;

    private final JdbcTemplate jdbcTemplate;
    private final TransactionTemplate transactionTemplate;
    private final InventoryReservationClient inventoryClient;

    public InventoryOperationOutbox(
            JdbcTemplate jdbcTemplate,
            PlatformTransactionManager transactionManager,
            InventoryReservationClient inventoryClient) {
        this.jdbcTemplate = jdbcTemplate;
        this.transactionTemplate = new TransactionTemplate(transactionManager);
        this.inventoryClient = inventoryClient;
    }

    public long enqueue(Integer orderId, String operationType, String targetOrderStatus) {
        return enqueue(orderId, operationType, "order:" + orderId + ":" + operationType,
                targetOrderStatus, null, null, null, null, false);
    }

    public void enqueueCheckoutRestock(Integer orderId, Integer warehouseId, List<OrderItemRequest> items) {
        for (var item : items) {
            enqueue(orderId, "CHECKOUT_RESTOCK", "checkout-restock:" + orderId + ":" + item.variantId(),
                    null, null, warehouseId, item.variantId(), item.quantity(), false);
        }
    }

    public void enqueueCaseRestock(
            Integer caseId,
            Integer orderId,
            Integer warehouseId,
            List<OrderItemRequest> items,
            boolean releaseBeforeRestock) {
        for (var item : items) {
            var operationKey = "payment-case:" + caseId + ":variant:" + item.variantId();
            enqueue(orderId, "CASE_RESTOCK", operationKey, null, caseId,
                    warehouseId, item.variantId(), item.quantity(), releaseBeforeRestock);
        }
    }

    private long enqueue(
            Integer orderId,
            String operationType,
            String operationKey,
            String targetOrderStatus,
            Integer caseId,
            Integer warehouseId,
            Integer variantId,
            Integer quantity,
            boolean releaseBeforeRestock) {
        var existingId = jdbcTemplate.query(
                    "SELECT operation_id, operation_type, case_id, target_order_status, warehouse_id, variant_id, " +
                            "quantity, release_before_restock FROM inventory_operations WHERE operation_key = ?",
                (rs, rowNum) -> {
                        boolean sameOperation = operationType.equals(rs.getString("operation_type"))
                                && java.util.Objects.equals(caseId, (Integer) rs.getObject("case_id"))
                                && java.util.Objects.equals(targetOrderStatus, rs.getString("target_order_status"))
                                && java.util.Objects.equals(warehouseId, (Integer) rs.getObject("warehouse_id"))
                                && java.util.Objects.equals(variantId, (Integer) rs.getObject("variant_id"))
                                && java.util.Objects.equals(quantity, (Integer) rs.getObject("quantity"))
                                && releaseBeforeRestock == rs.getBoolean("release_before_restock");
                        if (!sameOperation) {
                            throw new IllegalStateException("Inventory operation key already exists with a different payload");
                    }
                    return rs.getLong("operation_id");
                },
                operationKey);
        if (!existingId.isEmpty()) {
            long operationId = existingId.get(0);
            jdbcTemplate.update(
                    "UPDATE inventory_operations SET status = 'PENDING', next_attempt_at = CURRENT_TIMESTAMP, " +
                            "lease_until = NULL, last_error = NULL, " +
                            "updated_at = CURRENT_TIMESTAMP WHERE operation_id = ? AND status = 'FAILED'",
                    operationId);
            return operationId;
        }

        jdbcTemplate.update(
                "INSERT INTO inventory_operations " +
                            "(order_id, operation_type, operation_key, case_id, target_order_status, warehouse_id, " +
                            "variant_id, quantity, release_before_restock, status, next_attempt_at, created_at, updated_at) " +
                            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)",
                orderId, operationType, operationKey, caseId, targetOrderStatus,
                warehouseId, variantId, quantity, releaseBeforeRestock);
        return jdbcTemplate.queryForObject(
                "SELECT operation_id FROM inventory_operations WHERE operation_key = ?",
                Long.class, operationKey);
    }

    public boolean dispatchNow(long operationId) {
        var operation = claim(operationId);
        if (operation == null) {
            return isSucceeded(operationId);
        }
        execute(operation);
        return isSucceeded(operationId);
    }

    public List<InventoryOperationResponse> getOperations(Integer orderId) {
        return jdbcTemplate.query(
                "SELECT operation_id, order_id, operation_type, case_id, variant_id, quantity, status, attempts, next_attempt_at, updated_at, last_error " +
                        "FROM inventory_operations WHERE order_id = ? ORDER BY operation_id",
                (rs, rowNum) -> new InventoryOperationResponse(
                        rs.getLong("operation_id"),
                        rs.getInt("order_id"),
                        rs.getString("operation_type"),
                        (Integer) rs.getObject("case_id"),
                        (Integer) rs.getObject("variant_id"),
                        (Integer) rs.getObject("quantity"),
                        rs.getString("status"),
                        rs.getInt("attempts"),
                        rs.getTimestamp("next_attempt_at").toLocalDateTime(),
                        rs.getTimestamp("updated_at").toLocalDateTime(),
                        rs.getString("last_error")),
                orderId);
    }

    public List<InventoryOperationResponse> getOperationsForCase(Integer caseId) {
        return jdbcTemplate.query(
                "SELECT operation_id, order_id, operation_type, case_id, variant_id, quantity, status, attempts, next_attempt_at, updated_at, last_error " +
                        "FROM inventory_operations WHERE case_id = ? ORDER BY operation_id",
                (rs, rowNum) -> new InventoryOperationResponse(
                        rs.getLong("operation_id"),
                        rs.getInt("order_id"),
                        rs.getString("operation_type"),
                        (Integer) rs.getObject("case_id"),
                        (Integer) rs.getObject("variant_id"),
                        (Integer) rs.getObject("quantity"),
                        rs.getString("status"),
                        rs.getInt("attempts"),
                        rs.getTimestamp("next_attempt_at").toLocalDateTime(),
                        rs.getTimestamp("updated_at").toLocalDateTime(),
                        rs.getString("last_error")),
                caseId);
    }

    public List<InventoryOperationResponse> retryCaseOperations(Integer caseId) {
        var operationIds = transactionTemplate.execute(status -> {
            jdbcTemplate.update(
                    "UPDATE inventory_operations SET status = 'PENDING', next_attempt_at = CURRENT_TIMESTAMP, " +
                            "lease_until = NULL, last_error = NULL, updated_at = CURRENT_TIMESTAMP " +
                            "WHERE case_id = ? AND status = 'FAILED'",
                    caseId);
            return jdbcTemplate.query(
                    "SELECT operation_id FROM inventory_operations WHERE case_id = ? AND status = 'PENDING' " +
                            "ORDER BY operation_id",
                    (rs, rowNum) -> rs.getLong(1),
                    caseId);
        });
        if (operationIds.isEmpty()) {
            throw new IllegalStateException("Payment case has no failed Inventory operations to retry");
        }
        operationIds.forEach(this::dispatchNow);
        return getOperationsForCase(caseId);
    }

    @Scheduled(fixedDelayString = "${inventory.outbox.poll-interval-ms:2000}")
    public void processPendingOperations() {
        for (int i = 0; i < BATCH_SIZE; i++) {
            var operation = claimNext();
            if (operation == null) {
                return;
            }
            execute(operation);
        }
    }

    private ClaimedOperation claim(long operationId) {
        return transactionTemplate.execute(status -> {
            jdbcTemplate.update(
                    "UPDATE inventory_operations SET status = 'PENDING', next_attempt_at = CURRENT_TIMESTAMP, " +
                            "updated_at = CURRENT_TIMESTAMP WHERE operation_id = ? AND status = 'FAILED'",
                    operationId);
            var claimed = jdbcTemplate.update(
                    "UPDATE inventory_operations SET status = 'PROCESSING', attempts = attempts + 1, " +
                            "lease_until = ?, updated_at = CURRENT_TIMESTAMP " +
                            "WHERE operation_id = ? AND ((status IN ('PENDING', 'RETRY') " +
                            "AND next_attempt_at <= CURRENT_TIMESTAMP) OR " +
                            "(status = 'PROCESSING' AND lease_until < CURRENT_TIMESTAMP))",
                    java.sql.Timestamp.valueOf(LocalDateTime.now().plusSeconds(LEASE_SECONDS)), operationId);
            return claimed == 0 ? null : loadClaimed(operationId);
        });
    }

    private ClaimedOperation claimNext() {
        return transactionTemplate.execute(status -> {
            var candidateIds = jdbcTemplate.query(
                    "SELECT operation_id FROM inventory_operations WHERE " +
                            "(status IN ('PENDING', 'RETRY') AND next_attempt_at <= CURRENT_TIMESTAMP) OR " +
                            "(status = 'PROCESSING' AND lease_until < CURRENT_TIMESTAMP) " +
                            "ORDER BY created_at, operation_id LIMIT 1",
                    (rs, rowNum) -> rs.getLong(1));
            if (candidateIds.isEmpty()) {
                return null;
            }
            var operationId = candidateIds.get(0);
            var claimed = jdbcTemplate.update(
                    "UPDATE inventory_operations SET status = 'PROCESSING', attempts = attempts + 1, " +
                            "lease_until = ?, updated_at = CURRENT_TIMESTAMP " +
                            "WHERE operation_id = ? AND ((status IN ('PENDING', 'RETRY') " +
                            "AND next_attempt_at <= CURRENT_TIMESTAMP) OR " +
                            "(status = 'PROCESSING' AND lease_until < CURRENT_TIMESTAMP))",
                    java.sql.Timestamp.valueOf(LocalDateTime.now().plusSeconds(LEASE_SECONDS)), operationId);
            return claimed == 0 ? null : loadClaimed(operationId);
        });
    }

    private ClaimedOperation loadClaimed(long operationId) {
        return jdbcTemplate.queryForObject(
                "SELECT operation_id, order_id, operation_type, operation_key, case_id, target_order_status, " +
                        "warehouse_id, variant_id, quantity, release_before_restock, attempts " +
                        "FROM inventory_operations WHERE operation_id = ?",
                (rs, rowNum) -> new ClaimedOperation(
                        rs.getLong("operation_id"),
                        rs.getInt("order_id"),
                        rs.getString("operation_type"),
                        rs.getString("operation_key"),
                        (Integer) rs.getObject("case_id"),
                        rs.getString("target_order_status"),
                        (Integer) rs.getObject("warehouse_id"),
                        (Integer) rs.getObject("variant_id"),
                        (Integer) rs.getObject("quantity"),
                        rs.getBoolean("release_before_restock"),
                        rs.getInt("attempts")),
                operationId);
    }

    private void execute(ClaimedOperation operation) {
        try {
            LocalDateTime expiresAt = null;
            switch (operation.operationType()) {
                case "RESERVE", "ORDER_RESERVE" -> {
                    var warehouseId = jdbcTemplate.queryForObject(
                                "SELECT warehouse_id FROM orders WHERE order_id = ?", Integer.class, operation.orderId());
                    var reservationItems = jdbcTemplate.query(
                                "SELECT variant_id, quantity, unit_price FROM order_items WHERE order_id = ? " +
                                        "ORDER BY order_item_id",
                                (rs, rowNum) -> new OrderItemRequest(
                                        rs.getInt("variant_id"),
                                        rs.getInt("quantity"),
                                        rs.getBigDecimal("unit_price")),
                                operation.orderId());
                    boolean checkout = Boolean.TRUE.equals(jdbcTemplate.queryForObject(
                            "SELECT EXISTS (SELECT 1 FROM sales_checkouts WHERE order_id = ?)", Boolean.class,
                            operation.orderId()));
                    if (checkout) {
                        expiresAt = inventoryClient.reserveCheckout(operation.orderId(), warehouseId, reservationItems);
                    } else {
                        inventoryClient.reserve(operation.orderId(), warehouseId, reservationItems);
                    }
                }
                case "COMMIT", "ORDER_COMMIT", "PAYMENT_COMMIT" -> inventoryClient.commit(operation.orderId());
                case "RELEASE", "ORDER_RELEASE", "PAYMENT_RELEASE" -> inventoryClient.release(operation.orderId());
                case "CHECKOUT_RESTOCK" -> inventoryClient.restock(operation.operationKey(),
                        operation.warehouseId(), operation.variantId(), operation.quantity());
                case "CASE_RESTOCK" -> {
                    if (operation.releaseBeforeRestock()) {
                        inventoryClient.release(operation.orderId());
                    }
                    inventoryClient.restock(
                            operation.operationKey(),
                            operation.warehouseId(),
                            operation.variantId(),
                            operation.quantity());
                }
                default -> throw new IllegalStateException("Unsupported inventory operation: " + operation.operationType());
            }
            complete(operation, expiresAt);
        } catch (InventoryOperationRejectedException exception) {
            markFailed(operation, exception);
        } catch (RuntimeException exception) {
            scheduleRetry(operation, exception);
        }
    }

    private void complete(ClaimedOperation operation, LocalDateTime expiresAt) {
        transactionTemplate.executeWithoutResult(status -> {
            jdbcTemplate.queryForObject("SELECT order_id FROM orders WHERE order_id = ? FOR UPDATE",
                    Integer.class, operation.orderId());
            int claimed = jdbcTemplate.update(
                    "UPDATE inventory_operations SET status = 'SUCCEEDED', lease_until = NULL, last_error = NULL, " +
                            "updated_at = CURRENT_TIMESTAMP WHERE operation_id = ? AND status = 'PROCESSING' AND attempts = ?",
                    operation.operationId(), operation.attempts());
            if (claimed == 0) return;
            String target = operation.targetOrderStatus();
            var checkoutMethods = jdbcTemplate.query("SELECT payment_method FROM sales_checkouts WHERE order_id = ?",
                    (rs, row) -> rs.getString(1), operation.orderId());
            if (!checkoutMethods.isEmpty()) {
                String method = checkoutMethods.get(0);
                if ("ORDER_RESERVE".equals(operation.operationType())) {
                    jdbcTemplate.update("UPDATE sales_checkouts SET reservation_expires_at = ? WHERE order_id = ?",
                            expiresAt, operation.orderId());
                }
                if ("ORDER_RESERVE".equals(operation.operationType()) && "COD".equals(method)) {
                    enqueue(operation.orderId(), "PAYMENT_COMMIT", null);
                    target = null;
                } else if ("ORDER_RESERVE".equals(operation.operationType())
                        || ("PAYMENT_COMMIT".equals(operation.operationType()) && "COD".equals(method))) {
                    jdbcTemplate.update("""
                            INSERT INTO payments (order_id, amount, method, status, provider, idempotency_key, updated_at)
                            SELECT order_id, total_amount, ?, 'PENDING', 'MOCK', ?, CURRENT_TIMESTAMP
                            FROM orders WHERE order_id = ?
                            """, method, "checkout:" + operation.orderId(), operation.orderId());
                    target = "CONFIRMED";
                } else if ("CHECKOUT_RESTOCK".equals(operation.operationType())
                        && Boolean.TRUE.equals(jdbcTemplate.queryForObject("""
                            SELECT NOT EXISTS (SELECT 1 FROM inventory_operations
                            WHERE order_id = ? AND operation_type = 'CHECKOUT_RESTOCK' AND status <> 'SUCCEEDED')
                            """, Boolean.class, operation.orderId()))) {
                    target = "CANCELLED";
                }
            }
            if (target != null) {
                var currentStatus = jdbcTemplate.queryForObject(
                        "SELECT status FROM orders WHERE order_id = ?", String.class, operation.orderId());
                if (!target.equals(currentStatus)) {
                    jdbcTemplate.update("UPDATE orders SET status = ? WHERE order_id = ?",
                            target, operation.orderId());
                    jdbcTemplate.update(
                            "INSERT INTO order_status_history (order_id, from_status, to_status, reason) " +
                                    "VALUES (?, ?, ?, ?)",
                            operation.orderId(),
                            currentStatus,
                            target,
                            "Inventory " + operation.operationType().toLowerCase() + " completed");
                }
            }
            if (operation.caseId() != null) {
                jdbcTemplate.update(
                        "UPDATE payment_cases SET restocked_at = CURRENT_TIMESTAMP WHERE case_id = ? " +
                                "AND NOT EXISTS (SELECT 1 FROM inventory_operations " +
                                "WHERE case_id = ? AND status <> 'SUCCEEDED')",
                        operation.caseId(), operation.caseId());
            }
        });
    }

    private void scheduleRetry(ClaimedOperation operation, RuntimeException exception) {
        var delaySeconds = Math.min(MAX_RETRY_SECONDS, 1L << Math.min(operation.attempts(), 9));
        var error = exception.getMessage() == null ? exception.getClass().getSimpleName() : exception.getMessage();
        if (error.length() > 1000) {
            error = error.substring(0, 1000);
        }
        jdbcTemplate.update(
                "UPDATE inventory_operations SET status = 'RETRY', next_attempt_at = ?, lease_until = NULL, " +
                            "last_error = ?, updated_at = CURRENT_TIMESTAMP WHERE operation_id = ? AND status = 'PROCESSING' AND attempts = ?",
                java.sql.Timestamp.valueOf(LocalDateTime.now().plusSeconds(delaySeconds)),
                error,
                operation.operationId(), operation.attempts());
        logger.warn("Inventory operation {} for order {} failed on attempt {}; retrying in {} seconds",
                operation.operationId(), operation.orderId(), operation.attempts(), delaySeconds, exception);
    }

    private void markFailed(ClaimedOperation operation, RuntimeException exception) {
        transactionTemplate.executeWithoutResult(status -> {
            jdbcTemplate.queryForObject("SELECT order_id FROM orders WHERE order_id = ? FOR UPDATE",
                    Integer.class, operation.orderId());
            int claimed = jdbcTemplate.update(
                    "UPDATE inventory_operations SET status = 'FAILED', lease_until = NULL, last_error = ?, "
                            + "updated_at = CURRENT_TIMESTAMP WHERE operation_id = ? AND status = 'PROCESSING' AND attempts = ?",
                    shorten(exception.getMessage()), operation.operationId(), operation.attempts());
            if (claimed == 0) return;
            if ("PAYMENT_COMMIT".equals(operation.operationType())) {
                jdbcTemplate.update("""
                        UPDATE sales_checkouts SET reconciliation_required = TRUE
                        WHERE order_id = ? AND EXISTS
                        (SELECT 1 FROM payments WHERE order_id = ? AND status = 'SUCCESS')
                        """, operation.orderId(), operation.orderId());
            }
            if ("ORDER_RESERVE".equals(operation.operationType())
                    && operation.targetOrderStatus() != null) {
                var currentStatus = jdbcTemplate.queryForObject(
                        "SELECT status FROM orders WHERE order_id = ?", String.class, operation.orderId());
                if ("RESERVING".equals(currentStatus)) {
                    jdbcTemplate.update("UPDATE orders SET status = 'PENDING' WHERE order_id = ?", operation.orderId());
                    jdbcTemplate.update(
                            "INSERT INTO order_status_history (order_id, from_status, to_status, reason) " +
                                    "VALUES (?, ?, 'PENDING', ?)",
                            operation.orderId(),
                            currentStatus,
                            "Inventory reservation rejected: " + exception.getMessage());
                }
            }
        });
        logger.warn("Inventory operation {} for order {} was permanently rejected: {}",
                operation.operationId(), operation.orderId(), exception.getMessage());
    }

    private String shorten(String value) {
        if (value == null) {
            return "Inventory rejected the operation";
        }
        return value.length() > 1000 ? value.substring(0, 1000) : value;
    }

    private boolean isSucceeded(long operationId) {
        var statuses = jdbcTemplate.query(
                "SELECT status FROM inventory_operations WHERE operation_id = ?",
                (rs, rowNum) -> rs.getString(1),
                operationId);
        return !statuses.isEmpty() && "SUCCEEDED".equals(statuses.get(0));
    }

    private record ClaimedOperation(
            long operationId,
            Integer orderId,
            String operationType,
            String operationKey,
            Integer caseId,
            String targetOrderStatus,
            Integer warehouseId,
            Integer variantId,
            Integer quantity,
            boolean releaseBeforeRestock,
            int attempts) {
    }
}
