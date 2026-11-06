package com.retailcare.inventory.controller;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/admin")
public class DatabaseTableController {

    private static final List<String> MANAGED_TABLES = List.of(
            "categories", "products", "product_variants", "product_prices",
            "warehouses", "inventory", "inventory_transactions",
            "suppliers", "purchase_orders", "purchase_order_items"
    );

    private final JdbcTemplate jdbcTemplate;

    public DatabaseTableController(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @GetMapping("/tables")
    public List<String> getTables() {
        return MANAGED_TABLES.stream()
                .filter(this::tableExists)
                .toList();
    }

    @GetMapping("/{table}")
    public List<Map<String, Object>> getRows(@PathVariable String table) {
        TableMetadata metadata = getTableMetadata(table);
        return jdbcTemplate.queryForList("SELECT * FROM " + qualifiedTable(metadata.tableName()));
    }

    @GetMapping("/{table}/{id}")
    public Map<String, Object> getRow(@PathVariable String table, @PathVariable long id) {
        TableMetadata metadata = getTableMetadata(table);
        return findRow(metadata, id);
    }

    @PostMapping("/{table}")
    public ResponseEntity<Map<String, Object>> createRow(
            @PathVariable String table,
            @RequestBody Map<String, Object> values) {
        TableMetadata metadata = getTableMetadata(table);
        validateValues(metadata, values, false);

        String sql;
        Object[] parameters;
        if (values.isEmpty()) {
            sql = "INSERT INTO " + qualifiedTable(metadata.tableName()) + " DEFAULT VALUES RETURNING *";
            parameters = new Object[0];
        } else {
            String columns = values.keySet().stream()
                    .map(DatabaseTableController::quoteIdentifier)
                    .collect(Collectors.joining(", "));
            String placeholders = values.keySet().stream()
                    .map(ignored -> "?")
                    .collect(Collectors.joining(", "));
            sql = "INSERT INTO " + qualifiedTable(metadata.tableName())
                    + " (" + columns + ") VALUES (" + placeholders + ") RETURNING *";
            parameters = convertValues(metadata, values).values().toArray();
        }

        try {
            Map<String, Object> created = jdbcTemplate.queryForMap(sql, parameters);
            return ResponseEntity.status(HttpStatus.CREATED).body(created);
        } catch (DataIntegrityViolationException exception) {
            throw conflict();
        }
    }

    @PutMapping("/{table}/{id}")
    public Map<String, Object> updateRow(
            @PathVariable String table,
            @PathVariable long id,
            @RequestBody Map<String, Object> values) {
        TableMetadata metadata = getTableMetadata(table);
        validateValues(metadata, values, true);
        if (values.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cần cung cấp ít nhất một cột để cập nhật.");
        }

        String assignments = values.keySet().stream()
                .map(column -> quoteIdentifier(column) + " = ?")
                .collect(Collectors.joining(", "));
        List<Object> parameters = new ArrayList<>(convertValues(metadata, values).values());
        parameters.add(id);
        String sql = "UPDATE " + qualifiedTable(metadata.tableName()) + " SET " + assignments
                + " WHERE " + quoteIdentifier(metadata.primaryKey()) + " = ? RETURNING *";

        try {
            return jdbcTemplate.queryForMap(sql, parameters.toArray());
        } catch (org.springframework.dao.EmptyResultDataAccessException exception) {
            throw notFound(metadata.tableName(), id);
        } catch (DataIntegrityViolationException exception) {
            throw conflict();
        }
    }

    @DeleteMapping("/{table}/{id}")
    public ResponseEntity<Void> deleteRow(@PathVariable String table, @PathVariable long id) {
        TableMetadata metadata = getTableMetadata(table);
        String sql = "DELETE FROM " + qualifiedTable(metadata.tableName())
                + " WHERE " + quoteIdentifier(metadata.primaryKey()) + " = ?";
        try {
            int deleted = jdbcTemplate.update(sql, id);
            if (deleted == 0) {
                throw notFound(metadata.tableName(), id);
            }
            return ResponseEntity.noContent().build();
        } catch (DataIntegrityViolationException exception) {
            throw conflict();
        }
    }

    private Map<String, Object> findRow(TableMetadata metadata, long id) {
        String sql = "SELECT * FROM " + qualifiedTable(metadata.tableName())
                + " WHERE " + quoteIdentifier(metadata.primaryKey()) + " = ?";
        try {
            return jdbcTemplate.queryForMap(sql, id);
        } catch (org.springframework.dao.EmptyResultDataAccessException exception) {
            throw notFound(metadata.tableName(), id);
        }
    }

    private TableMetadata getTableMetadata(String requestedTable) {
        if (!MANAGED_TABLES.contains(requestedTable)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Bảng không được hỗ trợ.");
        }

        return jdbcTemplate.execute((ConnectionCallback<TableMetadata>) connection -> {
            DatabaseMetaData database = connection.getMetaData();
            Map<String, Integer> columns = new LinkedHashMap<>();
            try (ResultSet result = database.getColumns(connection.getCatalog(), "public", requestedTable, "%")) {
                while (result.next()) {
                    columns.put(result.getString("COLUMN_NAME"), result.getInt("DATA_TYPE"));
                }
            }
            if (columns.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy bảng trong database.");
            }

            String primaryKey = null;
            try (ResultSet result = database.getPrimaryKeys(connection.getCatalog(), "public", requestedTable)) {
                while (result.next()) {
                    primaryKey = result.getString("COLUMN_NAME");
                }
            }
            if (primaryKey == null) {
                throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Bảng không có khóa chính.");
            }
            return new TableMetadata(requestedTable, columns, primaryKey);
        });
    }

    private boolean tableExists(String table) {
        try {
            getTableMetadata(table);
            return true;
        } catch (ResponseStatusException exception) {
            if (exception.getStatusCode() == HttpStatus.NOT_FOUND) {
                return false;
            }
            throw exception;
        }
    }

    private void validateValues(TableMetadata metadata, Map<String, Object> values, boolean updating) {
        if (values == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Dữ liệu JSON không hợp lệ.");
        }
        for (String column : values.keySet()) {
            if (!metadata.columns().containsKey(column)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cột không tồn tại: " + column);
            }
            if (column.equals(metadata.primaryKey())) {
                String message = updating
                        ? "Không thể thay đổi khóa chính."
                        : "Không cần gửi khóa chính; database sẽ tự sinh giá trị.";
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
            }
        }
    }

    private Map<String, Object> convertValues(TableMetadata metadata, Map<String, Object> values) {
        Map<String, Object> converted = new LinkedHashMap<>();
        values.forEach((column, value) -> converted.put(column, convertValue(metadata.columns().get(column), value)));
        return converted;
    }

    private Object convertValue(int sqlType, Object value) {
        if (value == null) {
            return null;
        }
        try {
            if (sqlType == Types.TIMESTAMP && value instanceof String text) {
                try {
                    return Timestamp.valueOf(OffsetDateTime.parse(text).toLocalDateTime());
                } catch (DateTimeParseException ignored) {
                    return Timestamp.valueOf(LocalDateTime.parse(text.replace(' ', 'T')));
                }
            }
            if ((sqlType == Types.NUMERIC || sqlType == Types.DECIMAL) && value instanceof Number) {
                return new BigDecimal(value.toString());
            }
            return value;
        } catch (DateTimeParseException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Giá trị timestamp không hợp lệ.");
        }
    }

    private static String qualifiedTable(String table) {
        return "\"public\"." + quoteIdentifier(table);
    }

    private static String quoteIdentifier(String identifier) {
        return "\"" + identifier.replace("\"", "\"\"") + "\"";
    }

    private static ResponseStatusException notFound(String table, long id) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy bản ghi " + table + " có id " + id + ".");
    }

    private static ResponseStatusException conflict() {
        return new ResponseStatusException(
                HttpStatus.CONFLICT,
                "Dữ liệu vi phạm ràng buộc của database hoặc đang được bản ghi khác sử dụng."
        );
    }

    private record TableMetadata(String tableName, Map<String, Integer> columns, String primaryKey) {
    }
}
