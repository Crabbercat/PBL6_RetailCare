package com.example.test_db.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record OrderResponse(
		Integer orderId,
		Integer customerId,
		Integer createdBy,
		BigDecimal totalAmount,
		String status,
		LocalDateTime createdAt) {
}
