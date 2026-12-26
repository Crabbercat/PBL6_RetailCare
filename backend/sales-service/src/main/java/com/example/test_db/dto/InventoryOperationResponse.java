package com.example.test_db.dto;

import java.time.LocalDateTime;

public record InventoryOperationResponse(
        Long operationId,
        Integer orderId,
        String operationType,
        Integer caseId,
        Integer variantId,
        Integer quantity,
        String status,
        int attempts,
        LocalDateTime nextAttemptAt,
        LocalDateTime updatedAt,
        String lastError) {
}
