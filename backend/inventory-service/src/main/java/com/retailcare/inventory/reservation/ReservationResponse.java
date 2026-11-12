package com.retailcare.inventory.reservation;

import java.time.LocalDateTime;

public record ReservationResponse(
        Integer reservationId,
        Integer orderId,
        Integer warehouseId,
        Integer variantId,
        Integer quantity,
        String status,
        LocalDateTime expiresAt) {
}
