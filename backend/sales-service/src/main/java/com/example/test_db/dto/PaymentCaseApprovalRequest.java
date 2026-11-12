package com.example.test_db.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record PaymentCaseApprovalRequest(
        @NotNull Boolean approved,
        @Size(max = 500) String decisionReason) {
}
