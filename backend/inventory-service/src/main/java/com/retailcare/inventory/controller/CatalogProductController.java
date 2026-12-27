package com.retailcare.inventory.controller;

import com.retailcare.inventory.catalog.CatalogService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api")
public class CatalogProductController {
    private final CatalogService catalogService;

    public CatalogProductController(CatalogService catalogService) {
        this.catalogService = catalogService;
    }

    /** Saves the product, its variants and their prices together, or nothing at all. */
    @PostMapping("/admin/products/with-variants")
    public ResponseEntity<Map<String, Object>> createProduct(@RequestBody CatalogService.ProductRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(catalogService.create(request));
    }

    @GetMapping("/product_variants/lookup")
    public Map<String, Object> variantBySku(@RequestParam String sku) {
        return catalogService.variantBySku(sku);
    }
}
