package com.example.test_db.dto;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

public record OrderRequest(
		@NotNull @Positive Integer customerId,
		@Positive Integer warehouseId,
		List<@Valid OrderItemRequest> items) {
	public OrderRequest(Integer customerId, List<OrderItemRequest> items) {
		this(customerId, null, items);
	}
}
