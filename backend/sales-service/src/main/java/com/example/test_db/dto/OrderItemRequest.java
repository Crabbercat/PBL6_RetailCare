package com.example.test_db.dto;

import java.math.BigDecimal;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record OrderItemRequest(
		@NotNull @Min(1) Integer variantId,
		@NotNull @Min(1) Integer quantity,
		@NotNull @DecimalMin("0.00") BigDecimal unitPrice) {
}
