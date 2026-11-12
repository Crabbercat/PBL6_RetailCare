package com.retailcare.inventory.catalog;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import com.fasterxml.jackson.annotation.JsonAlias;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class CatalogService {
    private final CatalogRepository repository;

    public CatalogService(CatalogRepository repository) {
        this.repository = repository;
    }

    public List<Map<String, Object>> categories() { return repository.categories(); }
    public List<Map<String, Object>> products() { return repository.products(); }
    public List<Map<String, Object>> variants() { return repository.variants(); }
    public List<Map<String, Object>> prices() { return repository.prices(); }

    @Transactional
    public Map<String, Object> create(ProductRequest request) {
        if (request == null || request.name() == null || request.name().isBlank()) bad("Product name is required");
        if (request.categoryId() != null && !repository.categoryExists(request.categoryId())) bad("Category does not exist");
        if (request.variants() == null || request.variants().isEmpty()) bad("At least one product variant is required");
        for (VariantRequest variant : request.variants()) {
            if (variant == null || variant.sku() == null || variant.sku().isBlank() || variant.name() == null || variant.name().isBlank()) bad("Each variant requires sku and name");
            if (variant.price() == null || variant.price().signum() < 0) bad("Variant price must be zero or greater");
            if (repository.skuExists(variant.sku().trim())) bad("SKU already exists: " + variant.sku());
        }
        int productId = repository.createProduct(request.categoryId(), request.name().trim(), clean(request.brand()), clean(request.description()), "ACTIVE");
        for (VariantRequest variant : request.variants()) {
            int variantId = repository.createVariant(productId, variant.sku().trim(), variant.name().trim(), clean(variant.specifications()), "ACTIVE", clean(variant.imageUrl()));
            repository.createPrice(variantId, variant.price());
        }
        return repository.products().stream().filter(row -> ((Number) row.get("product_id")).intValue() == productId).findFirst().orElseThrow();
    }

    private static String clean(String value) { return value == null || value.isBlank() ? null : value.trim(); }
    private static void bad(String message) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }

    public record ProductRequest(@JsonAlias("category_id") Integer categoryId, String name, String brand, String description, List<VariantRequest> variants) { }
    public record VariantRequest(String sku, String name, String specifications, BigDecimal price, @JsonAlias("image_url") String imageUrl) { }
}
