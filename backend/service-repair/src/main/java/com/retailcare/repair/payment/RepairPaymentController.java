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
import org.springframework.web.bind.annotation.RestController;
import org.springframework.context.annotation.Profile;
import com.retailcare.repair.common.Caller;

import java.util.List;

@RestController
@Profile("!test")
@RequiredArgsConstructor
@RequestMapping("/api/repair-service/v1/repair-records/{repairId}/payments")
public class RepairPaymentController {
    private final RepairPaymentService service;

    @PostMapping
    public ResponseEntity<RepairPaymentResponse> pay(@RequestHeader(Caller.USER_ID_HEADER) Long userId,
                                                     @RequestHeader(Caller.ROLE_ID_HEADER) Integer roleId,
                                                     @PathVariable Long repairId,
                                                     @RequestHeader("Idempotency-Key") String idempotencyKey,
                                                     @Valid @RequestBody RepairPaymentRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(service.pay(Caller.of(userId, roleId), repairId, request, idempotencyKey));
    }

    /** customerId on the query is ignored: a Customer sees only their own record's payments. */
    @GetMapping
    public ResponseEntity<List<RepairPaymentResponse>> list(@RequestHeader(Caller.USER_ID_HEADER) Long userId,
                                                             @RequestHeader(Caller.ROLE_ID_HEADER) Integer roleId,
                                                             @PathVariable Long repairId) {
        return ResponseEntity.ok(service.list(Caller.of(userId, roleId), repairId));
    }
}
