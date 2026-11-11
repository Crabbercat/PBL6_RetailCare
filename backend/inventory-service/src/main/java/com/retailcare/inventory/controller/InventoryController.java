package com.retailcare.inventory.controller;

import com.retailcare.inventory.api.InventoryApi;
import com.retailcare.inventory.dto.InventoryResponse;
import com.retailcare.inventory.dto.TransactionRequest;
import com.retailcare.inventory.service.InventoryService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;
import java.util.List;

@RestController
public class InventoryController implements InventoryApi {

    private final InventoryService inventoryService;

    public InventoryController(InventoryService inventoryService) {
        this.inventoryService = inventoryService;
    }

    @Override
    public ResponseEntity<List<InventoryResponse>> getInventory(Integer warehouseId) {
        return ResponseEntity.ok(inventoryService.listInventory(warehouseId));
    }

    @Override
    public ResponseEntity<Void> createTransaction(TransactionRequest transactionRequest) {
        inventoryService.createTransaction(transactionRequest);
        return new ResponseEntity<>(HttpStatus.CREATED);
    }

}