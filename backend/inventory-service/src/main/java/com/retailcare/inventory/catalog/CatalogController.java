package com.retailcare.inventory.catalog;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class CatalogController {
    private final CatalogService service;

    public CatalogController(CatalogService service) { this.service = service; }

    @GetMapping("/categories")
    public List<Map<String, Object>> categories() { return service.categories(); }

    @GetMapping("/products")
    public List<Map<String, Object>> products() { return service.products(); }

    @GetMapping("/product_variants")
    public List<Map<String, Object>> variants() { return service.variants(); }

    @GetMapping("/product_prices")
    public List<Map<String, Object>> prices() { return service.prices(); }

    @PostMapping("/products")
    public ResponseEntity<Map<String, Object>> create(@RequestBody CatalogService.ProductRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(request));
    }
}
