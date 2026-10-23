package com.example.test_db.dto;

import java.math.BigDecimal;

public record OrderItemResponse(
		Integer orderItemId,
		Integer orderId,
		Integer variantId,
		Integer quantity,
		BigDecimal unitPrice,
		BigDecimal subtotal) {
}
