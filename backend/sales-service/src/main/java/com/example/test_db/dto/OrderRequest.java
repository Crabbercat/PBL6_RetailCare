package com.example.test_db.dto;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record OrderRequest(
		@NotNull @Positive Integer customerId,
		@Positive Integer warehouseId,
		List<@Valid OrderItemRequest> items,
		@Size(max = 100) String idempotencyKey) {
	public OrderRequest(Integer customerId, List<OrderItemRequest> items) {
		this(customerId, null, items, null);
	}

	public OrderRequest(Integer customerId, Integer warehouseId, List<OrderItemRequest> items) {
		this(customerId, warehouseId, items, null);
	}

	public OrderRequest(Integer customerId, List<OrderItemRequest> items, String idempotencyKey) {
		this(customerId, null, items, idempotencyKey);
	}
}
