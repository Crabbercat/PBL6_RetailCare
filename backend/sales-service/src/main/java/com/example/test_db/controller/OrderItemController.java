package com.example.test_db.controller;

import jakarta.validation.constraints.Min;

import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.example.test_db.dto.OrderItemResponse;
import com.example.test_db.service.SalesManagementService;

@Validated
@RestController
@RequestMapping("/api/order-items")
public class OrderItemController {
	private final SalesManagementService salesService;

	public OrderItemController(SalesManagementService salesService) {
		this.salesService = salesService;
	}

	@GetMapping("/{orderItemId}")
	public OrderItemResponse getOrderItem(@PathVariable @Min(1) Integer orderItemId) {
		return salesService.getOrderItem(orderItemId);
	}
}
