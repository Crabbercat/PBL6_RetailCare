package com.example.test_db.controller;

import java.net.URI;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.example.test_db.dto.OrderRequest;
import com.example.test_db.dto.OrderResponse;
import com.example.test_db.dto.OrderStatusRequest;
import com.example.test_db.dto.InventoryOperationResponse;
import com.example.test_db.dto.PaymentResponse;
import com.example.test_db.service.SalesManagementService;

@Validated
@RestController
@RequestMapping("/api/orders")
public class OrderController {
	private final SalesManagementService salesService;

	public OrderController(SalesManagementService salesService) {
		this.salesService = salesService;
	}

	@GetMapping
	public List<OrderResponse> getOrders(
			@RequestParam(required = false) @Min(1) Integer customerId,
			@RequestParam(required = false) String status,
			@RequestParam(defaultValue = "1") @Min(1) Integer page,
			@RequestParam(defaultValue = "20") @Min(1) @Max(100) Integer size) {
		return salesService.getOrders(customerId, status, page, size);
	}

	@PostMapping
	public ResponseEntity<OrderResponse> createOrder(@Valid @RequestBody OrderRequest request) {
		var created = salesService.createOrder(request);
		return ResponseEntity.created(URI.create("/api/orders/" + created.orderId())).body(created);
	}

	@GetMapping("/{orderId}")
	public OrderResponse getOrder(@PathVariable @Min(1) Integer orderId) {
		return salesService.getOrder(orderId);
	}

	@GetMapping("/{orderId}/status-history")
	public List<com.example.test_db.dto.OrderStatusHistoryResponse> getOrderStatusHistory(
			@PathVariable @Min(1) Integer orderId) {
		return salesService.getOrderStatusHistory(orderId);
	}

	@GetMapping("/{orderId}/inventory-operations")
	public List<InventoryOperationResponse> getInventoryOperations(@PathVariable @Min(1) Integer orderId) {
		return salesService.getInventoryOperations(orderId);
	}

	@PatchMapping("/{orderId}/status")
	public OrderResponse updateOrderStatus(
			@PathVariable @Min(1) Integer orderId,
			@Valid @RequestBody OrderStatusRequest request) {
		return salesService.updateOrderStatus(orderId, request.status(), request.reason());
	}

	@GetMapping("/{orderId}/payments")
	public List<PaymentResponse> getOrderPayments(@PathVariable @Min(1) Integer orderId) {
		return salesService.getOrderPayments(orderId);
	}

	@GetMapping("/{orderId}/items")
	public List<com.example.test_db.dto.OrderItemResponse> getOrderItems(@PathVariable @Min(1) Integer orderId) {
		return salesService.getOrderItems(orderId);
	}
}
