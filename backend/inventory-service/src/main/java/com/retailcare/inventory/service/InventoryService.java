package com.retailcare.inventory.service;

import com.retailcare.inventory.dto.InventoryResponse;
import com.retailcare.inventory.dto.TransactionRequest;
import com.retailcare.inventory.entity.InventoryEntity;
import com.retailcare.inventory.entity.InventoryTransactionEntity;
import com.retailcare.inventory.repository.InventoryRepository;
import com.retailcare.inventory.repository.InventoryTransactionRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.util.LinkedHashMap;

@Service
public class InventoryService {

    private final InventoryRepository inventoryRepository;
    private final InventoryTransactionRepository transactionRepository;

    public InventoryService(InventoryRepository inventoryRepository,
                            InventoryTransactionRepository transactionRepository) {
        this.inventoryRepository = inventoryRepository;
        this.transactionRepository = transactionRepository;
    }

    @Transactional(readOnly = true)
    public List<InventoryResponse> listInventory(Integer warehouseId) {
        List<InventoryEntity> inventory = warehouseId == null
                ? inventoryRepository.findAll()
                : inventoryRepository.findByWarehouseId(warehouseId);
        return inventory.stream().map(this::toResponse).toList();
    }

    @Transactional
    public void createTransaction(TransactionRequest request) {
        validateRequest(request);

        Integer warehouseId = request.getWarehouseId();
        Integer variantId = request.getVariantId();
        int quantity = request.getQuantity();
        String type = request.getType().getValue();
        String idempotencyKey = request.getIdempotencyKey() == null
                ? null
                : request.getIdempotencyKey().trim();

        if (idempotencyKey != null && !idempotencyKey.isEmpty()) {
            var existing = transactionRepository.findByIdempotencyKey(idempotencyKey);
            if (existing.isPresent()) {
                var transaction = existing.get();
                if (!warehouseId.equals(transaction.getWarehouseId())
                        || !variantId.equals(transaction.getVariantId())
                        || !Integer.valueOf(quantity).equals(transaction.getQuantity())
                        || !type.equals(transaction.getType())) {
                    throw new ResponseStatusException(
                            HttpStatus.CONFLICT, "Idempotency key was already used for a different transaction.");
                }
                return;
            }
        } else {
            idempotencyKey = null;
        }

        InventoryEntity inventory = inventoryRepository
                .findFirstByWarehouseIdAndVariantIdOrderByInventoryId(warehouseId, variantId)
                .orElse(null);

        if (inventory == null) {
            if ("OUT".equals(type)) {
                throw insufficientStock();
            }
            inventory = new InventoryEntity(warehouseId, variantId, quantity);
        } else {
            int updatedQuantity = "IN".equals(type)
                    ? inventory.getQuantity() + quantity
                    : inventory.getQuantity() - quantity;
            if (updatedQuantity < 0) {
                throw insufficientStock();
            }
            inventory.setQuantity(updatedQuantity);
        }

        inventoryRepository.save(inventory);
        transactionRepository.save(new InventoryTransactionEntity(
                warehouseId, variantId, quantity, type, idempotencyKey));
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getInventoryById(Integer inventoryId) {
        InventoryEntity entity = inventoryRepository.findById(inventoryId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Không tìm thấy inventory."));
        return toMap(entity);
    }

    @Transactional
    public Map<String, Object> createInventory(Map<String, Object> values) {
        Integer warehouseId = integerValue(values, "warehouse_id");
        Integer variantId = integerValue(values, "variant_id");
        Integer quantity = integerValue(values, "quantity");
        if (warehouseId == null || variantId == null || quantity == null || quantity < 0) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "warehouse_id, variant_id và quantity là bắt buộc.");
        }
        if (inventoryRepository.findFirstByWarehouseIdAndVariantIdOrderByInventoryId(warehouseId, variantId).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "An inventory row already exists for this warehouse and variant.");
        }
        return toMap(inventoryRepository.save(new InventoryEntity(warehouseId, variantId, quantity)));
    }

    @Transactional
    public Map<String, Object> updateInventory(Integer inventoryId, Map<String, Object> values) {
        InventoryEntity entity = inventoryRepository.findByIdForUpdate(inventoryId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Không tìm thấy inventory."));
        if (values.containsKey("warehouse_id")) {
            entity.setWarehouseId(integerValue(values, "warehouse_id"));
        }
        if (values.containsKey("variant_id")) {
            entity.setVariantId(integerValue(values, "variant_id"));
        }
        if (values.containsKey("quantity")) {
            Integer quantity = integerValue(values, "quantity");
            if (quantity == null || quantity < 0) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "quantity không hợp lệ.");
            }
            entity.setQuantity(quantity);
        }
        return toMap(inventoryRepository.save(entity));
    }

    @Transactional
    public void deleteInventory(Integer inventoryId) {
        if (!inventoryRepository.existsById(inventoryId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy inventory.");
        }
        inventoryRepository.deleteById(inventoryId);
    }

    private void validateRequest(TransactionRequest request) {
        if (request == null
                || request.getWarehouseId() == null
                || request.getVariantId() == null
                || request.getQuantity() == null
                || request.getQuantity() <= 0
                || request.getType() == null) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Thông tin giao dịch nhập/xuất không hợp lệ.");
        }
    }

    private ResponseStatusException insufficientStock() {
        return new ResponseStatusException(
                HttpStatus.CONFLICT, "Không đủ tồn kho để xuất hàng.");
    }

    private InventoryResponse toResponse(InventoryEntity entity) {
        return new InventoryResponse()
                .inventoryId(entity.getInventoryId())
                .warehouseId(entity.getWarehouseId())
                .variantId(entity.getVariantId())
                .quantity(entity.getQuantity());
    }

    private Map<String, Object> toMap(InventoryEntity entity) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("inventory_id", entity.getInventoryId());
        result.put("warehouse_id", entity.getWarehouseId());
        result.put("variant_id", entity.getVariantId());
        result.put("quantity", entity.getQuantity());
        result.put("updated_at", entity.getUpdatedAt());
        return result;
    }

    private Integer integerValue(Map<String, Object> values, String key) {
        Object value = values == null ? null : values.get(key);
        if (value instanceof Number number) {
            return number.intValue();
        }
        if (value instanceof String text) {
            try {
                return Integer.valueOf(text);
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }
}
