package com.retailcare.inventory.controller;

import com.retailcare.inventory.api.InventoryApi;
import com.retailcare.inventory.dto.InventoryResponse;
import com.retailcare.inventory.dto.TransactionRequest;
import com.retailcare.inventory.entity.InventoryEntity;
import com.retailcare.inventory.repository.InventoryRepository;
import com.retailcare.inventory.security.InventoryActorInterceptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@RestController
public class InventoryController implements InventoryApi {

    // Gọi "Cánh tay robot" vào làm việc
    @Autowired
    private InventoryRepository inventoryRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    // ----- DỊCH VỤ 1: LẤY TỒN KHO THẬT TỪ DATABASE -----
    @Override
    public ResponseEntity<List<InventoryResponse>> getInventory(Integer warehouseId) {
        
        List<InventoryEntity> khoHangThat = warehouseId == null
            ? inventoryRepository.findAll()
            : inventoryRepository.findByWarehouseId(warehouseId);

        List<InventoryResponse> danhSachTraVe = new ArrayList<>();

        for (InventoryEntity entity : khoHangThat) {
            InventoryResponse hop = new InventoryResponse();
            hop.setInventoryId(entity.getInventoryId());
            hop.setWarehouseId(entity.getWarehouseId());
            hop.setVariantId(entity.getVariantId());
            hop.setQuantity(entity.getQuantity());
            
            danhSachTraVe.add(hop);
        }

        return ResponseEntity.ok(danhSachTraVe);
    }

    // ----- DỊCH VỤ 2: TẠO GIAO DỊCH -----
    @Override
    @Transactional
    public ResponseEntity<Void> createTransaction(TransactionRequest transactionRequest) {
        Integer warehouseId = transactionRequest.getWarehouseId();
        Integer variantId = transactionRequest.getVariantId();
        Integer quantity = transactionRequest.getQuantity();
        String type = transactionRequest.getType() == null
                ? ""
            : transactionRequest.getType().getValue();
        String idempotencyKey = transactionRequest.getIdempotencyKey() == null
                || transactionRequest.getIdempotencyKey().isBlank()
                        ? null
                        : transactionRequest.getIdempotencyKey().trim();

        if (warehouseId == null || variantId == null || quantity == null || quantity <= 0
                || (!type.equals("IN") && !type.equals("OUT"))
                || (idempotencyKey != null && idempotencyKey.length() > 150)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thông tin giao dịch nhập/xuất không hợp lệ.");
        }

        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT inventory_id, quantity FROM inventory "
                        + "WHERE warehouse_id = ? AND variant_id = ? ORDER BY inventory_id LIMIT 1 FOR UPDATE",
                warehouseId, variantId);
        if (idempotencyKey != null) {
            List<Map<String, Object>> existingTransactions = jdbcTemplate.queryForList(
                    "SELECT warehouse_id, variant_id, quantity, type FROM inventory_transactions " +
                            "WHERE idempotency_key = ?",
                    idempotencyKey);
            if (!existingTransactions.isEmpty()) {
                Map<String, Object> existing = existingTransactions.get(0);
                boolean sameRequest = warehouseId.equals(((Number) existing.get("warehouse_id")).intValue())
                        && variantId.equals(((Number) existing.get("variant_id")).intValue())
                        && quantity.equals(((Number) existing.get("quantity")).intValue())
                        && type.equals(existing.get("type"));
                if (!sameRequest) {
                    throw new ResponseStatusException(
                            HttpStatus.CONFLICT, "Idempotency key was already used for a different transaction.");
                }
                return new ResponseEntity<>(HttpStatus.CREATED);
            }
        }
        if (rows.isEmpty()) {
            if (type.equals("OUT")) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Không đủ tồn kho để xuất hàng.");
            }
            jdbcTemplate.update(
                    "INSERT INTO inventory (warehouse_id, variant_id, quantity, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)",
                    warehouseId, variantId, quantity);
        } else {
            Map<String, Object> row = rows.get(0);
            int currentQuantity = ((Number) row.get("quantity")).intValue();
            int updatedQuantity = type.equals("IN") ? currentQuantity + quantity : currentQuantity - quantity;
            if (updatedQuantity < 0) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Không đủ tồn kho để xuất hàng.");
            }
            jdbcTemplate.update(
                    "UPDATE inventory SET quantity = ?, updated_at = CURRENT_TIMESTAMP WHERE inventory_id = ?",
                    updatedQuantity, row.get("inventory_id"));
        }

        jdbcTemplate.update(
                "INSERT INTO inventory_transactions (warehouse_id, variant_id, quantity, type, idempotency_key, created_by) "
                        + "VALUES (?, ?, ?, ?, ?, ?)",
                warehouseId, variantId, quantity, type, idempotencyKey, InventoryActorInterceptor.currentActor());
        return new ResponseEntity<>(HttpStatus.CREATED);
    }
}
