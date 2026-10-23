package com.example.test_db.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record PaymentResponse(
		Integer paymentId,
		Integer orderId,
		BigDecimal amount,
		String method,
		String status,
		LocalDateTime paidAt) {
}
