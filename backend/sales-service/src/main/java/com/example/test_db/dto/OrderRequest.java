package com.example.test_db.dto;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

public record OrderRequest(
		@NotNull @Positive Integer customerId,
		List<@Valid OrderItemRequest> items) {
}
