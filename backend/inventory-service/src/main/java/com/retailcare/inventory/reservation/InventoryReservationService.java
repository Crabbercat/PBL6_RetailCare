package com.retailcare.inventory.reservation;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.Map;

import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class InventoryReservationService {
    private static final int RESERVATION_MINUTES = 15;
    private final JdbcTemplate jdbcTemplate;

    public InventoryReservationService(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @Transactional
    public ReservationResponse reserve(ReservationRequest request) {
        validate(request);
        expireReservations();
        Map<String, Object> row;
        try {
            row = jdbcTemplate.queryForMap(
                    // Serialize reservations for the same stock row before checking existing reservations.
                    "SELECT inventory_id, quantity FROM inventory WHERE warehouse_id = ? AND variant_id = ? " +
                            "ORDER BY inventory_id LIMIT 1 FOR UPDATE",
                    request.warehouseId(), request.variantId());
        } catch (EmptyResultDataAccessException exception) {
            throw conflict("Inventory item does not exist");
        }
        var existing = findExisting(request);
        if (existing != null) {
            if (existing.quantity().equals(request.quantity())) {
                return existing;
            }
            throw conflict("An active reservation already exists for this order item");
        }
        int available = ((Number) row.get("quantity")).intValue()
                - activeQuantity(request.warehouseId(), request.variantId());
        if (available < request.quantity()) {
            throw conflict("Insufficient available inventory");
        }
        var expiresAt = LocalDateTime.now().plusMinutes(RESERVATION_MINUTES);
        jdbcTemplate.update(
                "INSERT INTO inventory_reservations (order_id, warehouse_id, variant_id, quantity, status, expires_at, created_at) " +
                        "VALUES (?, ?, ?, ?, 'RESERVED', ?, CURRENT_TIMESTAMP)",
                request.orderId(), request.warehouseId(), request.variantId(),
                request.quantity(), Timestamp.valueOf(expiresAt));
        Integer id = jdbcTemplate.queryForObject(
                "SELECT reservation_id FROM inventory_reservations WHERE order_id = ? AND warehouse_id = ? " +
                        "AND variant_id = ? AND status = 'RESERVED' ORDER BY reservation_id DESC LIMIT 1",
                Integer.class, request.orderId(), request.warehouseId(), request.variantId());
        return new ReservationResponse(id, request.orderId(), request.warehouseId(), request.variantId(),
                request.quantity(), "RESERVED", expiresAt);
    }

    @Transactional
    public void releaseOrder(Integer orderId) {
        expireReservations();
        jdbcTemplate.update(
                "UPDATE inventory_reservations SET status = 'RELEASED', released_at = CURRENT_TIMESTAMP " +
                        "WHERE order_id = ? AND status = 'RESERVED'", orderId);
    }

    @Transactional
    public void commitOrder(Integer orderId) {
        expireReservations();
        var reservations = jdbcTemplate.queryForList(
                "SELECT reservation_id, warehouse_id, variant_id, quantity FROM inventory_reservations " +
                        "WHERE order_id = ? AND status = 'RESERVED' " +
                        "ORDER BY warehouse_id, variant_id, reservation_id FOR UPDATE", orderId);
        if (reservations.isEmpty()) {
            if (hasReservationWithStatus(orderId, "COMMITTED")) {
                return;
            }
            throw conflict("No active inventory reservation exists for this order");
        }
        for (var reservation : reservations) {
            var inventory = jdbcTemplate.queryForMap(
                    "SELECT inventory_id, quantity FROM inventory WHERE warehouse_id = ? AND variant_id = ? FOR UPDATE",
                    reservation.get("warehouse_id"), reservation.get("variant_id"));
            int current = ((Number) inventory.get("quantity")).intValue();
            int quantity = ((Number) reservation.get("quantity")).intValue();
            if (current < quantity) {
                throw conflict("Inventory changed before reservation commit");
            }
            jdbcTemplate.update("UPDATE inventory SET quantity = ?, updated_at = CURRENT_TIMESTAMP WHERE inventory_id = ?",
                    current - quantity, inventory.get("inventory_id"));
            jdbcTemplate.update(
                    "INSERT INTO inventory_transactions (warehouse_id, variant_id, quantity, type, order_id) VALUES (?, ?, ?, 'OUT', ?)",
                    reservation.get("warehouse_id"), reservation.get("variant_id"), quantity, orderId);
            jdbcTemplate.update(
                    "UPDATE inventory_reservations SET status = 'COMMITTED', released_at = CURRENT_TIMESTAMP WHERE reservation_id = ?",
                    reservation.get("reservation_id"));
        }
    }

    private ReservationResponse findExisting(ReservationRequest request) {
        var rows = jdbcTemplate.queryForList(
                "SELECT reservation_id, order_id, warehouse_id, variant_id, quantity, status, expires_at " +
                        "FROM inventory_reservations WHERE order_id = ? AND warehouse_id = ? AND variant_id = ? " +
                        "AND status = 'RESERVED' ORDER BY reservation_id DESC LIMIT 1",
                request.orderId(), request.warehouseId(), request.variantId());
        if (rows.isEmpty()) {
            return null;
        }
        var row = rows.get(0);
        return new ReservationResponse(
                ((Number) row.get("reservation_id")).intValue(),
                ((Number) row.get("order_id")).intValue(),
                ((Number) row.get("warehouse_id")).intValue(),
                ((Number) row.get("variant_id")).intValue(),
                ((Number) row.get("quantity")).intValue(),
                (String) row.get("status"),
                ((Timestamp) row.get("expires_at")).toLocalDateTime());
    }

    private int activeQuantity(Integer warehouseId, Integer variantId) {
        Integer value = jdbcTemplate.queryForObject(
                "SELECT COALESCE(SUM(quantity), 0) FROM inventory_reservations " +
                        "WHERE warehouse_id = ? AND variant_id = ? AND status = 'RESERVED' AND expires_at > CURRENT_TIMESTAMP",
                Integer.class, warehouseId, variantId);
        return value == null ? 0 : value;
    }

    private void expireReservations() {
        jdbcTemplate.update(
                "UPDATE inventory_reservations SET status = 'EXPIRED', released_at = CURRENT_TIMESTAMP " +
                        "WHERE status = 'RESERVED' AND expires_at <= CURRENT_TIMESTAMP");
    }

    private boolean hasReservationWithStatus(Integer orderId, String status) {
        return Boolean.TRUE.equals(jdbcTemplate.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM inventory_reservations WHERE order_id = ? AND status = ?)",
                Boolean.class, orderId, status));
    }

    private void validate(ReservationRequest request) {
        if (request == null || request.orderId() == null || request.orderId() < 1
                || request.warehouseId() == null || request.warehouseId() < 1
                || request.variantId() == null || request.variantId() < 1
                || request.quantity() == null || request.quantity() < 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "orderId, warehouseId, variantId and quantity must be positive");
        }
    }

    private ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }
}
