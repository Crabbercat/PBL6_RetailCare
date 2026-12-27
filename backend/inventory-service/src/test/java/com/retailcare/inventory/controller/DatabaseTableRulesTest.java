package com.retailcare.inventory.controller;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.Types;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class DatabaseTableRulesTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final DatabaseTableController controller = new DatabaseTableController(jdbc);

    @BeforeEach
    void describeTables() throws Exception {
        var connection = mock(Connection.class);
        var metadata = mock(DatabaseMetaData.class);
        when(connection.getMetaData()).thenReturn(metadata);
        when(jdbc.execute(any(ConnectionCallback.class))).thenAnswer(call ->
                ((ConnectionCallback<?>) call.getArgument(0)).doInConnection(connection));
        table(metadata, "categories", "category_id", "name", "parent_id");
        table(metadata, "product_variants", "variant_id", "sku");
        table(metadata, "product_prices", "price_id", "start_at", "end_at");
    }

    @Test
    void rejectsPriceThatEndsBeforeItStarts() {
        assertStatus(400, () -> controller.createRow("product_prices",
                Map.of("start_at", "2027-02-01T00:00:00Z", "end_at", "2027-01-01T00:00:00Z")));
    }

    @Test
    void rejectsSkuUsedByAnotherVariant() {
        when(jdbc.queryForObject(contains("lower(sku)"), eq(Boolean.class), any(), any())).thenReturn(true);
        assertStatus(409, () -> controller.updateRow("product_variants", 5, Map.of("sku", "USED")));
    }

    @Test
    void rejectsCategoryWithoutNameTwiceOrInsideItself() {
        assertStatus(400, () -> controller.createRow("categories", Map.of()));
        when(jdbc.queryForObject(contains("RECURSIVE"), eq(Boolean.class), any(), any())).thenReturn(true);
        assertStatus(400, () -> controller.updateRow("categories", 1, Map.of("parent_id", 2)));
        when(jdbc.queryForObject(contains("lower(name)"), eq(Boolean.class), any(), any())).thenReturn(true);
        assertStatus(409, () -> controller.createRow("categories", Map.of("name", "Laptops")));
    }

    private static void assertStatus(int expected, org.junit.jupiter.api.function.Executable action) {
        assertEquals(expected, assertThrows(ResponseStatusException.class, action).getStatusCode().value());
    }

    private static void table(DatabaseMetaData metadata, String name, String key, String... columns) throws Exception {
        when(metadata.getColumns(any(), any(), eq(name), any())).thenAnswer(call -> {
            var rows = mock(ResultSet.class);
            int[] at = {-1};
            when(rows.next()).thenAnswer(next -> ++at[0] <= columns.length);
            when(rows.getString("COLUMN_NAME")).thenAnswer(get -> at[0] == 0 ? key : columns[at[0] - 1]);
            when(rows.getInt("DATA_TYPE")).thenAnswer(get ->
                    at[0] > 0 && columns[at[0] - 1].endsWith("_at") ? Types.TIMESTAMP : Types.VARCHAR);
            return rows;
        });
        when(metadata.getPrimaryKeys(any(), any(), eq(name))).thenAnswer(call -> {
            var rows = mock(ResultSet.class);
            when(rows.next()).thenReturn(true, false);
            when(rows.getString("COLUMN_NAME")).thenReturn(key);
            return rows;
        });
    }
}
