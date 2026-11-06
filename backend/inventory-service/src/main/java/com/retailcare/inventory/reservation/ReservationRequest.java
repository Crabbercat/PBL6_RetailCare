package com.retailcare.inventory.reservation;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record ReservationRequest(
        @NotNull @Min(1) Integer orderId,
        @NotNull @Min(1) Integer warehouseId,
        @NotNull @Min(1) Integer variantId,
        @NotNull @Min(1) Integer quantity) {
}
