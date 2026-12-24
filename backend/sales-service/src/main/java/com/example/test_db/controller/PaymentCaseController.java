package com.example.test_db.controller;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import java.util.List;

import com.example.test_db.dto.PaymentCaseApprovalRequest;
import com.example.test_db.dto.PaymentCaseRequest;
import com.example.test_db.dto.PaymentCaseResponse;
import com.example.test_db.dto.InventoryOperationResponse;
import com.example.test_db.service.SalesManagementService;

@Validated
@RestController
@RequestMapping("/api/payment-cases")
public class PaymentCaseController {
    private final com.example.test_db.security.OwnershipGuard guard;

    public record Note(@jakarta.validation.constraints.NotBlank String action,
            @jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max=1500) String body) {}

    @GetMapping("/{caseId}/activity")
    public java.util.Map<String,Object> activity(@PathVariable int caseId) {
        return salesService.activity(caseId);
    }

    @PostMapping("/{caseId}/activity")
    public java.util.Map<String,Object> add(@PathVariable int caseId,@RequestBody @Valid Note note) {
        return salesService.addCaseNote(caseId,note.action(),note.body());
    }

    private final SalesManagementService salesService;

    public PaymentCaseController(SalesManagementService salesService, com.example.test_db.security.OwnershipGuard guard) {
        this.guard=guard;
        this.salesService = salesService;
    }

    @PostMapping
    public ResponseEntity<PaymentCaseResponse> create(@Valid @RequestBody PaymentCaseRequest request) {
        guard.authenticatedUser();
        return ResponseEntity.status(HttpStatus.CREATED).body(salesService.createPaymentCase(request));
    }

    @GetMapping
    public List<PaymentCaseResponse> list() {
        guard.authenticatedUser();
        return salesService.getPaymentCases();
    }

    @GetMapping("/{caseId}")
    public PaymentCaseResponse get(@PathVariable @Min(1) Integer caseId) {
        guard.authenticatedUser();
        return salesService.getPaymentCase(caseId);
    }

    @GetMapping("/order/{orderId}")
    public List<PaymentCaseResponse> listForOrder(@PathVariable @Min(1) Integer orderId) {
        guard.authenticatedUser();
        return salesService.getPaymentCasesForOrder(orderId);
    }

    @PatchMapping("/{caseId}/approval")
    public PaymentCaseResponse approve(@PathVariable @Min(1) Integer caseId,
            @Valid @RequestBody PaymentCaseApprovalRequest request) {
        guard.authenticatedUser();
        return salesService.approvePaymentCase(caseId, request.approved(), request.decisionReason());
    }

    @GetMapping("/{caseId}/inventory-operations")
    public List<InventoryOperationResponse> getInventoryOperations(@PathVariable @Min(1) Integer caseId) {
        guard.authenticatedUser();
        return salesService.getPaymentCaseInventoryOperations(caseId);
    }

    @PostMapping("/{caseId}/inventory-operations/retry")
    public List<InventoryOperationResponse> retryInventoryOperations(@PathVariable @Min(1) Integer caseId) {
        guard.authenticatedUser();
        return salesService.retryPaymentCaseInventoryOperations(caseId);
    }
}
