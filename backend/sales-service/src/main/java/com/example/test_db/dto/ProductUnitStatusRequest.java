package com.example.test_db.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ProductUnitStatusRequest(
		@NotBlank @Size(max = 50) String status,
		boolean inspectionPassed,
		boolean retirementApproved) {
}
