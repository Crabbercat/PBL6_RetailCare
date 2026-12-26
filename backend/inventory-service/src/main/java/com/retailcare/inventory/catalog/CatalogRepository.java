package com.retailcare.inventory.catalog;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

@Repository
public class CatalogRepository {
    private final JdbcTemplate jdbc;

    public CatalogRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Map<String, Object>> categories() {
        return jdbc.queryForList("SELECT category_id, parent_id, name, description FROM categories ORDER BY name, category_id");
    }

    public List<Map<String, Object>> products() {
        return jdbc.queryForList("SELECT product_id, category_id, name, brand, description, status FROM products ORDER BY product_id DESC");
    }

    public List<Map<String, Object>> variants() {
        return jdbc.queryForList("SELECT variant_id, product_id, sku, name, specifications, status, image_url FROM product_variants ORDER BY variant_id");
    }

    public List<Map<String, Object>> prices() {
        return jdbc.queryForList("SELECT price_id, variant_id, price, start_at, end_at FROM product_prices ORDER BY start_at DESC NULLS LAST, price_id DESC");
    }

    public java.util.Optional<BigDecimal> currentPrice(int variantId) {
        return jdbc.queryForList("""
                SELECT pp.price FROM product_prices pp
                JOIN product_variants v ON v.variant_id = pp.variant_id
                JOIN products p ON p.product_id = v.product_id
                WHERE pp.variant_id = ? AND v.status = 'ACTIVE' AND p.status = 'ACTIVE'
                  AND (start_at IS NULL OR start_at <= CURRENT_TIMESTAMP)
                  AND (end_at IS NULL OR end_at > CURRENT_TIMESTAMP)
                ORDER BY start_at DESC NULLS LAST, price_id DESC
                LIMIT 1
                """, BigDecimal.class, variantId).stream().findFirst();
    }

    public boolean categoryExists(Integer id) {
        return id == null || Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM categories WHERE category_id = ?)", Boolean.class, id));
    }

    public boolean skuExists(String sku) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM product_variants WHERE lower(sku) = lower(?) )", Boolean.class, sku));
    }

    public List<Map<String, Object>> variantsBySku(String sku) {
        return jdbc.queryForList("SELECT variant_id, product_id, sku, name, specifications, status, image_url FROM product_variants WHERE lower(sku) = lower(?) ORDER BY variant_id", sku);
    }

    public int createProduct(Integer categoryId, String name, String brand, String description, String status) {
        return jdbc.queryForObject("INSERT INTO products(category_id, name, brand, description, status) VALUES (?, ?, ?, ?, ?) RETURNING product_id",
                Integer.class, categoryId, name, brand, description, status);
    }

    public int createVariant(int productId, String sku, String name, String specifications, String status, String imageUrl) {
        return jdbc.queryForObject("INSERT INTO product_variants(product_id, sku, name, specifications, status, image_url) VALUES (?, ?, ?, ?, ?, ?) RETURNING variant_id",
                Integer.class, productId, sku, name, specifications, status, imageUrl);
    }

    public void createPrice(int variantId, BigDecimal price) {
        jdbc.update("INSERT INTO product_prices(variant_id, price, start_at) VALUES (?, ?, CURRENT_TIMESTAMP)", variantId, price);
    }
}
