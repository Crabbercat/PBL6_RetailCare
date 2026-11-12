package com.example.test_db.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

public record MockPaymentWebhookRequest(
		@NotNull @Positive Integer paymentId,
		@NotBlank String eventId,
		@NotBlank String status,
		@NotBlank String signature) {
}
