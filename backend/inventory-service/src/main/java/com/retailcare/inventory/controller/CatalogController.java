package com.retailcare.inventory.controller;

import com.retailcare.inventory.catalog.CatalogRepository;
import java.math.BigDecimal;

import com.retailcare.inventory.service.ResourceCrudService;
import com.retailcare.inventory.service.ResourceCrudService.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class CatalogController {

    private final ResourceCrudService crudService;

    private final CatalogRepository catalogRepository;

    public CatalogController(ResourceCrudService crudService, CatalogRepository catalogRepository) {
        this.crudService = crudService;
        this.catalogRepository = catalogRepository;
    }

    @GetMapping("/product_variants/{id}/current-price")
    public ResponseEntity<BigDecimal> currentPrice(@PathVariable int id) {
        return ResponseEntity.of(catalogRepository.currentPrice(id));
    }

    @GetMapping("/categories")
    public List<Map<String, Object>> listCategories() {
        return crudService.list(Resource.CATEGORY);
    }

    @GetMapping("/categories/{id}")
    public Map<String, Object> getCategory(@PathVariable long id) {
        return crudService.get(Resource.CATEGORY, id);
    }

    @PostMapping("/categories")
    public ResponseEntity<Map<String, Object>> createCategory(@RequestBody Map<String, Object> body) {
        return created(Resource.CATEGORY, body);
    }

    @PutMapping("/categories/{id}")
    public Map<String, Object> updateCategory(@PathVariable long id, @RequestBody Map<String, Object> body) {
        return crudService.update(Resource.CATEGORY, id, body);
    }

    @DeleteMapping("/categories/{id}")
    public ResponseEntity<Void> deleteCategory(@PathVariable long id) {
        return deleted(Resource.CATEGORY, id);
    }

    @GetMapping("/products")
    public List<Map<String, Object>> listProducts() { return crudService.list(Resource.PRODUCT); }
    @GetMapping("/products/{id}")
    public Map<String, Object> getProduct(@PathVariable long id) { return crudService.get(Resource.PRODUCT, id); }
    @PostMapping("/products")
    public ResponseEntity<Map<String, Object>> createProduct(@RequestBody Map<String, Object> body) {
        return created(Resource.PRODUCT, body);
    }
    @PutMapping("/products/{id}")
    public Map<String, Object> updateProduct(@PathVariable long id, @RequestBody Map<String, Object> body) {
        return crudService.update(Resource.PRODUCT, id, body);
    }
    @DeleteMapping("/products/{id}")
    public ResponseEntity<Void> deleteProduct(@PathVariable long id) { return deleted(Resource.PRODUCT, id); }

    @GetMapping("/product_variants")
    public List<Map<String, Object>> listVariants() { return crudService.list(Resource.PRODUCT_VARIANT); }
    @GetMapping("/product_variants/{id}")
    public Map<String, Object> getVariant(@PathVariable long id) { return crudService.get(Resource.PRODUCT_VARIANT, id); }
    @PostMapping("/product_variants")
    public ResponseEntity<Map<String, Object>> createVariant(@RequestBody Map<String, Object> body) {
        return created(Resource.PRODUCT_VARIANT, body);
    }
    @PutMapping("/product_variants/{id}")
    public Map<String, Object> updateVariant(@PathVariable long id, @RequestBody Map<String, Object> body) {
        return crudService.update(Resource.PRODUCT_VARIANT, id, body);
    }
    @DeleteMapping("/product_variants/{id}")
    public ResponseEntity<Void> deleteVariant(@PathVariable long id) {
        return deleted(Resource.PRODUCT_VARIANT, id);
    }

    @GetMapping("/product_prices")
    public List<Map<String, Object>> listPrices() { return crudService.list(Resource.PRODUCT_PRICE); }
    @GetMapping("/product_prices/{id}")
    public Map<String, Object> getPrice(@PathVariable long id) { return crudService.get(Resource.PRODUCT_PRICE, id); }
    @PostMapping("/product_prices")
    public ResponseEntity<Map<String, Object>> createPrice(@RequestBody Map<String, Object> body) {
        return created(Resource.PRODUCT_PRICE, body);
    }
    @PutMapping("/product_prices/{id}")
    public Map<String, Object> updatePrice(@PathVariable long id, @RequestBody Map<String, Object> body) {
        return crudService.update(Resource.PRODUCT_PRICE, id, body);
    }
    @DeleteMapping("/product_prices/{id}")
    public ResponseEntity<Void> deletePrice(@PathVariable long id) { return deleted(Resource.PRODUCT_PRICE, id); }

    private ResponseEntity<Map<String, Object>> created(Resource resource, Map<String, Object> body) {
        return ResponseEntity.status(HttpStatus.CREATED).body(crudService.create(resource, body));
    }

    private ResponseEntity<Void> deleted(Resource resource, long id) {
        crudService.delete(resource, id);
        return ResponseEntity.noContent().build();
    }
}
