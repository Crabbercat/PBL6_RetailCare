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
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.example.test_db.dto.WarrantyRequest;
import com.example.test_db.dto.WarrantyResponse;
import com.example.test_db.dto.WarrantyStatusRequest;
import com.example.test_db.service.SalesManagementService;

@Validated
@RestController
@RequestMapping("/api/warranties")
public class WarrantyController {
	private final SalesManagementService salesService;

	public WarrantyController(SalesManagementService salesService) {
		this.salesService = salesService;
	}

	@PostMapping
	public ResponseEntity<WarrantyResponse> createWarranty(@Valid @RequestBody WarrantyRequest request) {
		var created = salesService.createWarranty(request);
		return ResponseEntity.created(URI.create("/api/warranties/" + created.warrantyId())).body(created);
	}

	@GetMapping
	public List<WarrantyResponse> getWarranties(
			@RequestParam(required = false) @Min(1) Integer unitId,
			@RequestParam(required = false) @Min(1) Integer customerId,
			@RequestParam(required = false) String status,
			@RequestParam(defaultValue = "1") @Min(1) Integer page,
			@RequestParam(defaultValue = "20") @Min(1) @Max(100) Integer size) {
		return salesService.getWarranties(unitId, customerId, status, page, size);
	}

	@GetMapping("/{warrantyId}")
	public WarrantyResponse getWarranty(@PathVariable @Min(1) Integer warrantyId) {
		return salesService.getWarranty(warrantyId);
	}

	@PatchMapping("/{warrantyId}/status")
	public WarrantyResponse updateWarrantyStatus(
			@PathVariable @Min(1) Integer warrantyId,
			@Valid @RequestBody WarrantyStatusRequest request) {
		return salesService.updateWarrantyStatus(warrantyId, request.status());
	}

	@PutMapping("/{warrantyId}")
	public WarrantyResponse updateWarranty(
			@PathVariable @Min(1) Integer warrantyId,
			@Valid @RequestBody WarrantyRequest request) {
		return salesService.updateWarranty(warrantyId, request);
	}
}
