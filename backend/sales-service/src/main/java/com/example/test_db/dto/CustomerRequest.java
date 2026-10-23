package com.example.test_db.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CustomerRequest(
		@NotBlank @Size(max = 150) String fullname,
		@NotBlank @Size(max = 20) String phone,
		String address,
		@Email @Size(max = 150) String email) {
}
