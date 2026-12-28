package com.example.test_db.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record OrderStatusRequest(@NotBlank @Size(max = 50) String status, @Size(max = 200) String reason) {
    public OrderStatusRequest(String status) { this(status, null); }
}
