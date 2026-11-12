package com.retailcare.inventory.service;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.math.BigDecimal;

@Service
public class ResourceCrudService {

    private final JdbcTemplate jdbcTemplate;

    public ResourceCrudService(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public List<Map<String, Object>> list(Resource resource) {
        return jdbcTemplate.queryForList(
                "SELECT * FROM " + resource.table + " ORDER BY " + resource.idColumn);
    }

    public Map<String, Object> get(Resource resource, long id) {
        try {
            return jdbcTemplate.queryForMap(
                    "SELECT * FROM " + resource.table
                            + " WHERE " + resource.idColumn + " = ?", id);
        } catch (EmptyResultDataAccessException exception) {
            throw notFound(resource, id);
        }
    }

    public Map<String, Object> create(Resource resource, Map<String, Object> values) {
        List<String> columns = validate(resource, values, -1);
        String sql = "INSERT INTO " + resource.table + " ("
                + String.join(", ", columns) + ") VALUES ("
                + columns.stream().map(column -> "?").collect(Collectors.joining(", "))
                + ") RETURNING *";
        try {
            return jdbcTemplate.queryForMap(sql, columns.stream()
                    .map(values::get).toArray());
        } catch (DataIntegrityViolationException exception) {
            throw conflict(resource);
        }
    }

    public Map<String, Object> update(Resource resource, long id,
                                      Map<String, Object> values) {
        List<String> columns = validate(resource, values, id);
        String assignments = columns.stream()
                .map(column -> column + " = ?")
                .collect(Collectors.joining(", "));
        List<Object> parameters = columns.stream()
                .map(values::get)
                .collect(Collectors.toCollection(ArrayList::new));
        parameters.add(id);
        try {
            return jdbcTemplate.queryForMap(
                    "UPDATE " + resource.table + " SET " + assignments
                            + " WHERE " + resource.idColumn + " = ? RETURNING *",
                    parameters.toArray());
        } catch (EmptyResultDataAccessException exception) {
            throw notFound(resource, id);
        } catch (DataIntegrityViolationException exception) {
            throw conflict(resource);
        }
    }

    public void delete(Resource resource, long id) {
        try {
            int deleted = jdbcTemplate.update(
                    "DELETE FROM " + resource.table
                            + " WHERE " + resource.idColumn + " = ?", id);
            if (deleted == 0) {
                throw notFound(resource, id);
            }
        } catch (DataIntegrityViolationException exception) {
            throw conflict(resource);
        }
    }

    private List<String> validate(Resource resource, Map<String, Object> values, long resourceId) {
        if (values == null || values.isEmpty()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Request phải có ít nhất một trường dữ liệu.");
        }
        if (!resource.writableColumns.containsAll(values.keySet())) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Request chứa trường dữ liệu không hợp lệ.");
        }
        validateValues(resource, values, resourceId);
        return new ArrayList<>(values.keySet());
    }

    private void validateValues(Resource resource, Map<String, Object> values, long resourceId) {
        if (values.containsKey("quantity") && nonNegativeInteger(values.get("quantity")) == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "quantity must be a non-negative integer.");
        }
        if (values.containsKey("price") && nonNegativeDecimal(values.get("price")) == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "price must be a non-negative number.");
        }
        if (resource == Resource.PRODUCT_VARIANT) {
            boolean creating = resourceId < 0;
            String sku = text(values.get("sku"));
            String name = text(values.get("name"));
            Integer productId = positiveInteger(values.get("product_id"));
            if (creating && (sku == null || name == null || productId == null)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "product_id, sku and name are required for a product variant.");
            }
            if (values.containsKey("sku") && sku == null || values.containsKey("name") && name == null
                    || values.containsKey("product_id") && productId == null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Variant fields cannot be blank or non-positive.");
            }
            if (productId != null && !exists("products", "product_id", productId)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Product does not exist.");
            }
            if (sku != null) {
                Boolean duplicate = jdbcTemplate.queryForObject(
                        "SELECT EXISTS (SELECT 1 FROM product_variants WHERE lower(sku) = lower(?) AND variant_id <> ?)",
                        Boolean.class, sku, resourceId);
                if (Boolean.TRUE.equals(duplicate)) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "SKU already exists: " + sku);
                }
            }
        }
        if (resource == Resource.PRODUCT_PRICE && values.containsKey("variant_id")
                && positiveInteger(values.get("variant_id")) == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "variant_id must be positive.");
        }
    }

    private boolean exists(String table, String idColumn, Integer id) {
        return Boolean.TRUE.equals(jdbcTemplate.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM " + table + " WHERE " + idColumn + " = ?)", Boolean.class, id));
    }

    private String text(Object value) {
        if (value == null || value.toString().isBlank()) return null;
        return value.toString().trim();
    }

    private Integer positiveInteger(Object value) {
        Integer parsed = nonNegativeInteger(value);
        return parsed != null && parsed > 0 ? parsed : null;
    }

    private Integer nonNegativeInteger(Object value) {
        try {
            int parsed = value instanceof Number number ? number.intValue() : Integer.parseInt(String.valueOf(value));
            return parsed >= 0 ? parsed : null;
        } catch (RuntimeException exception) {
            return null;
        }
    }

    private BigDecimal nonNegativeDecimal(Object value) {
        try {
            BigDecimal parsed = value instanceof BigDecimal decimal ? decimal : new BigDecimal(String.valueOf(value));
            return parsed.signum() >= 0 ? parsed : null;
        } catch (RuntimeException exception) {
            return null;
        }
    }

    private ResponseStatusException notFound(Resource resource, long id) {
        return new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Không tìm thấy " + resource.table + " với id " + id + ".");
    }

    private ResponseStatusException conflict(Resource resource) {
        return new ResponseStatusException(
                HttpStatus.CONFLICT, "Dữ liệu vi phạm ràng buộc của " + resource.table + ".");
    }

    public enum Resource {
        CATEGORY("categories", "category_id", "parent_id", "name", "description"),
        PRODUCT("products", "product_id", "category_id", "name", "brand", "description", "status"),
        PRODUCT_VARIANT("product_variants", "variant_id",
                "product_id", "sku", "name", "specifications", "status", "image_url"),
        PRODUCT_PRICE("product_prices", "price_id", "variant_id", "price", "start_at", "end_at"),
        WAREHOUSE("warehouses", "warehouse_id", "name", "address", "status"),
        SUPPLIER("suppliers", "supplier_id", "name", "phone", "email", "address", "status"),
        PURCHASE_ORDER("purchase_orders", "purchase_order_id",
                "supplier_id", "created_by", "status", "total_amount"),
        PURCHASE_ORDER_ITEM("purchase_order_items", "item_id",
                "purchase_order_id", "variant_id", "quantity", "unit_price");

        private final String table;
        private final String idColumn;
        private final List<String> writableColumns;

        Resource(String table, String idColumn, String... writableColumns) {
            this.table = table;
            this.idColumn = idColumn;
            this.writableColumns = Arrays.asList(writableColumns);
        }
    }
}
