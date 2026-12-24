package com.example.test_db.controller;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Max;
import java.util.List;
import org.springframework.web.bind.annotation.RequestParam;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.validation.annotation.Validated;

import com.example.test_db.dto.PaymentRequest;
import com.example.test_db.dto.PaymentResponse;
import com.example.test_db.dto.PaymentStatusRequest;
import com.example.test_db.dto.MockPaymentWebhookRequest;
import com.example.test_db.service.SalesManagementService;

@Validated
@RestController
@RequestMapping("/api/payments")
public class PaymentController {
	private final SalesManagementService salesService;

	public PaymentController(SalesManagementService salesService) {
		this.salesService = salesService;
	}

	@PostMapping
	public ResponseEntity<PaymentResponse> createPayment(@Valid @RequestBody PaymentRequest request) {
		var created = salesService.createPayment(request);
		return ResponseEntity.status(HttpStatus.CREATED).body(created);
	}

	@GetMapping
	public List<PaymentResponse> getPayments(
			@RequestParam(defaultValue = "1") @Min(1) Integer page,
			@RequestParam(defaultValue = "20") @Min(1) @Max(100) Integer size) {
		return salesService.getPayments(page, size);
	}

	@GetMapping("/{paymentId}")
	public PaymentResponse getPayment(@PathVariable @Min(1) Integer paymentId) {
		return salesService.getPayment(paymentId);
	}

	@PatchMapping("/{paymentId}/status")
	public PaymentResponse updatePaymentStatus(
			@PathVariable @Min(1) Integer paymentId,
			@Valid @RequestBody PaymentStatusRequest request) {
		return salesService.updatePaymentStatus(paymentId, request);
	}

	@PostMapping("/webhook/mock")
	public PaymentResponse mockWebhook(@Valid @RequestBody MockPaymentWebhookRequest request) {
		return salesService.processMockWebhook(request);
	}
}
