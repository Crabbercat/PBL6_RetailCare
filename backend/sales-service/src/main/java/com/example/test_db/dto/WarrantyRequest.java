package com.example.test_db.dto;

import java.time.LocalDateTime;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record WarrantyRequest(
		@NotNull @Positive Integer unitId,
		@Size(max = 50) String type,
		LocalDateTime startDate,
		LocalDateTime endDate,
		@Size(max = 50) String status) {
}
