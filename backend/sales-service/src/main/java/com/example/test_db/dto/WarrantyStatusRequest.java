package com.example.test_db.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record WarrantyStatusRequest(@NotBlank @Size(max = 50) String status) {
}
