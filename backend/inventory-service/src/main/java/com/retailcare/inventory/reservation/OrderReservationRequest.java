package com.retailcare.inventory.reservation;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import java.util.List;

public record OrderReservationRequest(@NotEmpty List<@Valid ReservationRequest> items) {
}
