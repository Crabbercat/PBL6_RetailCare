package com.example.test_db.dto;

import java.math.BigDecimal;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record PaymentRequest(
		@NotNull @Positive Integer orderId,
		@NotNull @DecimalMin(value = "0.01") BigDecimal amount,
		@NotBlank @Size(max = 50) String method,
		@NotBlank @Size(max = 50) String status) {
}
