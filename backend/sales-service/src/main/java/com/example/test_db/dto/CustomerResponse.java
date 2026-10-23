package com.example.test_db.dto;

public record CustomerResponse(
		Integer customerId,
		Integer userId,
		String fullname,
		String phone,
		String address,
		String email) {
}
