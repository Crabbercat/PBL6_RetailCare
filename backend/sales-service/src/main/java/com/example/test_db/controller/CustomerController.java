package com.example.test_db.controller;

import java.net.URI;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.example.test_db.dto.CustomerRequest;
import com.example.test_db.dto.CustomerResponse;
import com.example.test_db.dto.ProductUnitResponse;
import com.example.test_db.service.SalesManagementService;

@Validated
@RestController
@RequestMapping("/api/customers")
public class CustomerController {
	private final SalesManagementService salesService;

	public CustomerController(SalesManagementService salesService) {
		this.salesService = salesService;
	}

	@GetMapping
	public List<CustomerResponse> getCustomers(
			@RequestParam(required = false) String keyword,
			@RequestParam(defaultValue = "1") @Min(1) Integer page,
			@RequestParam(defaultValue = "20") @Min(1) @Max(100) Integer size) {
		return salesService.getCustomers(keyword, page, size);
	}

	@PostMapping
	public ResponseEntity<CustomerResponse> createCustomer(@Valid @RequestBody CustomerRequest request) {
		var created = salesService.createCustomer(request);
		return ResponseEntity.created(URI.create("/api/customers/" + created.customerId())).body(created);
	}

	@GetMapping("/{customerId}")
	public CustomerResponse getCustomer(@PathVariable @Min(1) Integer customerId) {
		return salesService.getCustomer(customerId);
	}

	@PutMapping("/{customerId}")
	public CustomerResponse updateCustomer(
			@PathVariable @Min(1) Integer customerId,
			@Valid @RequestBody CustomerRequest request) {
		return salesService.updateCustomer(customerId, request);
	}

	@DeleteMapping("/{customerId}")
	public ResponseEntity<Void> deleteCustomer(@PathVariable @Min(1) Integer customerId) {
		salesService.deleteCustomer(customerId);
		return ResponseEntity.noContent().build();
	}

	@GetMapping("/{customerId}/product-units")
	public List<ProductUnitResponse> getCustomerProductUnits(@PathVariable @Min(1) Integer customerId) {
		return salesService.getCustomerProductUnits(customerId);
	}
}
