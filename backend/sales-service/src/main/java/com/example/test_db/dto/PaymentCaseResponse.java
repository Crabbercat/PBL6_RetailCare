package com.example.test_db.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record PaymentCaseResponse(
		Integer caseId,
		Integer orderId,
		Integer paymentId,
		String type,
		String status,
		BigDecimal amount,
		String reason,
		LocalDateTime createdAt,
		LocalDateTime approvedAt,
		String decisionReason,
		LocalDateTime restockedAt) {
}
