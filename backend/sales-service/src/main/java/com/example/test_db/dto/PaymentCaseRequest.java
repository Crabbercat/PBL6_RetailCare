package com.example.test_db.dto;

import java.math.BigDecimal;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record PaymentCaseRequest(
		@NotNull @Positive Integer paymentId,
		@NotBlank @Size(max = 20) String type,
		@NotNull @DecimalMin("0.01") BigDecimal amount,
		@NotBlank @Size(max = 500) String reason, @Positive Integer orderItemId, @Positive Integer quantity) {
    public PaymentCaseRequest(Integer paymentId, String type, BigDecimal amount, String reason) {
        this(paymentId,type,amount,reason,null,null);
    }
}
