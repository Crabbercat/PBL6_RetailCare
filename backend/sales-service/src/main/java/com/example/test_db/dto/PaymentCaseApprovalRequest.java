package com.example.test_db.dto;

import jakarta.validation.constraints.NotNull;

public record PaymentCaseApprovalRequest(@NotNull Boolean approved) {
}
