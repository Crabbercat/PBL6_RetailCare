package com.example.test_db.dto;

import java.math.BigDecimal;

public record CheckoutResponse(Integer orderId, String orderStatus, String checkoutStatus,
        BigDecimal totalAmount, Integer paymentId, String paymentStatus) {
}
