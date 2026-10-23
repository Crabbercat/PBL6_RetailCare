package com.example.test_db.dto;

import java.time.LocalDateTime;

public record WarrantyResponse(
		Integer warrantyId,
		Integer unitId,
		String type,
		LocalDateTime startDate,
		LocalDateTime endDate,
		String status) {
}
