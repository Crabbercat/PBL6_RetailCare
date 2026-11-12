package com.retailcare.repair.payment;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

public record RepairPaymentRequest(
        @NotNull Long customerId,
        @NotNull @DecimalMin("0.01") BigDecimal amount) {
}
