package com.example.test_db.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record PaymentStatusRequest(
		@NotBlank @Size(max = 50) String status,
		boolean refundConfirmed, @Size(max = 200) String reason) {
	public PaymentStatusRequest(String status, boolean refundConfirmed) { this(status, refundConfirmed, null); }
}
