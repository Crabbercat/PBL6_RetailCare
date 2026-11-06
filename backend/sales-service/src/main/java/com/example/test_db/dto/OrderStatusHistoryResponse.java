package com.example.test_db.dto;

import java.time.LocalDateTime;

public record OrderStatusHistoryResponse(
		Integer historyId,
		Integer orderId,
		String fromStatus,
		String toStatus,
		String reason,
		LocalDateTime createdAt) {
}
