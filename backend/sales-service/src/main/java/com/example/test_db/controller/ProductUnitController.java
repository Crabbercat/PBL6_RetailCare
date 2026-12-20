package com.example.test_db.controller;

import java.net.URI;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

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

import com.example.test_db.dto.ProductUnitRequest;
import com.example.test_db.dto.ProductUnitResponse;
import com.example.test_db.dto.ProductUnitStatusRequest;
import com.example.test_db.dto.WarrantyResponse;
import com.example.test_db.service.SalesManagementService;

@Validated
@RestController
@RequestMapping("/api/product-units")
public class ProductUnitController {
	private final SalesManagementService salesService;

	public ProductUnitController(SalesManagementService salesService) {
		this.salesService = salesService;
	}

	@PostMapping
	public ResponseEntity<ProductUnitResponse> registerProductUnit(
			@Valid @RequestBody ProductUnitRequest request) {
		var created = salesService.registerProductUnit(request);
		return ResponseEntity.created(URI.create("/api/product-units/" + created.serialNumber())).body(created);
	}

	@GetMapping
	public List<ProductUnitResponse> getProductUnits(
			@RequestParam(required = false) @Min(1) Integer customerId,
			@RequestParam(required = false) String status,
			@RequestParam(defaultValue = "1") @Min(1) Integer page,
			@RequestParam(defaultValue = "20") @Min(1) @Max(100) Integer size) {
		return salesService.getProductUnits(customerId, status, page, size);
	}

	@PatchMapping("/{serialNumber}/status")
	public ProductUnitResponse updateProductUnitStatus(
			@PathVariable @NotBlank String serialNumber,
			@Valid @RequestBody ProductUnitStatusRequest request) {
		return salesService.updateProductUnitStatus(serialNumber, request);
	}

	@GetMapping("/{serialNumber}")
	public ProductUnitResponse getProductUnit(@PathVariable @NotBlank String serialNumber) {
		return salesService.getProductUnit(serialNumber);
	}

	@GetMapping("/by-id/{unitId}")
	public ProductUnitResponse getProductUnitById(@PathVariable @Min(1) Integer unitId) {
		return salesService.getProductUnitById(unitId);
	}

	@GetMapping("/{serialNumber}/warranty")
	public WarrantyResponse getWarranty(@PathVariable @NotBlank String serialNumber) {
		return salesService.getWarrantyBySerialNumber(serialNumber);
	}
}
