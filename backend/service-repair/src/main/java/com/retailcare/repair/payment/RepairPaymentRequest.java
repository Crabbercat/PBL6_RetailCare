package com.retailcare.repair.payment;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

/** The payer is the customer of the repair record; a customer_id sent by the client is ignored (P1). */
public record RepairPaymentRequest(
        @NotNull @DecimalMin("0.01") BigDecimal amount) {
}
