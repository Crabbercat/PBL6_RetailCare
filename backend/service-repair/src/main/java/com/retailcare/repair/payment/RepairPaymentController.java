package com.retailcare.repair.payment;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.context.annotation.Profile;

import java.util.List;

@RestController
@Profile("!test")
@RequiredArgsConstructor
@RequestMapping("/api/repair-service/v1/repair-records/{repairId}/payments")
public class RepairPaymentController {
    private final RepairPaymentService service;

    @PostMapping
    public ResponseEntity<RepairPaymentResponse> pay(@PathVariable Long repairId,
                                                     @RequestHeader("Idempotency-Key") String idempotencyKey,
                                                     @Valid @RequestBody RepairPaymentRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.pay(repairId, request, idempotencyKey));
    }

    @GetMapping
    public ResponseEntity<List<RepairPaymentResponse>> list(@PathVariable Long repairId,
                                                             @RequestParam(required = false) Long customerId) {
        return ResponseEntity.ok(service.list(repairId, customerId));
    }
}
