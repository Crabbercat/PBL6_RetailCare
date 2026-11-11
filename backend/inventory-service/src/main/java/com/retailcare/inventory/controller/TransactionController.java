package com.retailcare.inventory.controller;

import com.retailcare.inventory.entity.InventoryTransactionEntity;
import com.retailcare.inventory.repository.InventoryTransactionRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/inventory/transactions")
public class TransactionController {

    private final InventoryTransactionRepository transactionRepository;

    public TransactionController(InventoryTransactionRepository transactionRepository) {
        this.transactionRepository = transactionRepository;
    }

    @GetMapping
    public List<Map<String, Object>> listTransactions() {
        return transactionRepository.findAll().stream().map(this::toResponse).toList();
    }

    @GetMapping("/{transactionId}")
    public Map<String, Object> getTransaction(@PathVariable Integer transactionId) {
        return toResponse(findTransaction(transactionId));
    }

    @PutMapping("/{transactionId}")
    public Map<String, Object> updateTransaction(
            @PathVariable Integer transactionId,
            @RequestBody Map<String, Object> values) {
        InventoryTransactionEntity transaction = findTransaction(transactionId);
        if (values.containsKey("warehouse_id")) {
            transaction.setWarehouseId(integerValue(values, "warehouse_id"));
        }
        if (values.containsKey("variant_id")) {
            transaction.setVariantId(integerValue(values, "variant_id"));
        }
        if (values.containsKey("quantity")) {
            Integer quantity = integerValue(values, "quantity");
            if (quantity == null || quantity <= 0) {
                throw invalidRequest();
            }
            transaction.setQuantity(quantity);
        }
        if (values.containsKey("type")) {
            String type = String.valueOf(values.get("type"));
            if (!type.equals("IN") && !type.equals("OUT")) {
                throw invalidRequest();
            }
            transaction.setType(type);
        }
        if (values.containsKey("created_by")) {
            transaction.setCreatedBy(integerValue(values, "created_by"));
        }
        return toResponse(transactionRepository.save(transaction));
    }

    @DeleteMapping("/{transactionId}")
    public ResponseEntity<Void> deleteTransaction(@PathVariable Integer transactionId) {
        if (!transactionRepository.existsById(transactionId)) {
            throw notFound();
        }
        transactionRepository.deleteById(transactionId);
        return ResponseEntity.noContent().build();
    }

    private InventoryTransactionEntity findTransaction(Integer transactionId) {
        return transactionRepository.findById(transactionId)
                .orElseThrow(this::notFound);
    }

    private Map<String, Object> toResponse(InventoryTransactionEntity transaction) {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("transaction_id", transaction.getTransactionId());
        response.put("warehouse_id", transaction.getWarehouseId());
        response.put("variant_id", transaction.getVariantId());
        response.put("quantity", transaction.getQuantity());
        response.put("type", transaction.getType());
        response.put("created_by", transaction.getCreatedBy());
        return response;
    }

    private Integer integerValue(Map<String, Object> values, String key) {
        Object value = values.get(key);
        if (value instanceof Number number) {
            return number.intValue();
        }
        try {
            return Integer.valueOf(String.valueOf(value));
        } catch (NumberFormatException exception) {
            throw invalidRequest();
        }
    }

    private ResponseStatusException invalidRequest() {
        return new ResponseStatusException(
                HttpStatus.BAD_REQUEST, "Dữ liệu giao dịch không hợp lệ.");
    }

    private ResponseStatusException notFound() {
        return new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Không tìm thấy giao dịch.");
    }
}
