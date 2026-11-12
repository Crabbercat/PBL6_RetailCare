package com.example.test_db.dto;

import java.time.LocalDateTime;

public record ProductUnitResponse(
		Integer unitId,
		Integer orderItemId,
		Integer variantId,
		Integer customerId,
		String serialNumber,
		LocalDateTime soldAt,
		String status) {
	public ProductUnitResponse(Integer unitId, Integer orderItemId, Integer customerId,
			String serialNumber, LocalDateTime soldAt, String status) {
		this(unitId, orderItemId, null, customerId, serialNumber, soldAt, status);
	}
}
