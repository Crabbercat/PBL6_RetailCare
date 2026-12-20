package com.retailcare.inventory.reservation;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Validated
@RestController
@RequestMapping("/api/inventory/reservations")
public class InventoryReservationController {
    private final InventoryReservationService reservationService;

    public InventoryReservationController(InventoryReservationService reservationService) {
        this.reservationService = reservationService;
    }

    @PostMapping
    public ResponseEntity<ReservationResponse> reserve(@Valid @RequestBody ReservationRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(reservationService.reserve(request));
    }

    @PostMapping("/{orderId}/commit")
    public ResponseEntity<Void> commit(@PathVariable @Min(1) Integer orderId) {
        reservationService.commitOrder(orderId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/batch")
    public ResponseEntity<java.util.List<ReservationResponse>> reserveOrder(
            @Valid @RequestBody OrderReservationRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(reservationService.reserveOrder(request));
    }

    @DeleteMapping("/{orderId}")
    public ResponseEntity<Void> release(@PathVariable @Min(1) Integer orderId) {
        reservationService.releaseOrder(orderId);
        return ResponseEntity.noContent().build();
    }
}
