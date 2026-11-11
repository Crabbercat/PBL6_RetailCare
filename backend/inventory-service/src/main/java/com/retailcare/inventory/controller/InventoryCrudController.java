package com.retailcare.inventory.controller;

import com.retailcare.inventory.service.InventoryService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/inventory")
public class InventoryCrudController {

    private final InventoryService inventoryService;

    public InventoryCrudController(InventoryService inventoryService) {
        this.inventoryService = inventoryService;
    }

    @GetMapping("/{inventoryId}")
    public ResponseEntity<Map<String, Object>> getInventoryById(@PathVariable Integer inventoryId) {
        return ResponseEntity.ok(inventoryService.getInventoryById(inventoryId));
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> createInventory(
            @RequestBody Map<String, Object> values) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(inventoryService.createInventory(values));
    }

    @PutMapping("/{inventoryId}")
    public ResponseEntity<Map<String, Object>> updateInventory(
            @PathVariable Integer inventoryId, @RequestBody Map<String, Object> values) {
        return ResponseEntity.ok(inventoryService.updateInventory(inventoryId, values));
    }

    @DeleteMapping("/{inventoryId}")
    public ResponseEntity<Void> deleteInventory(@PathVariable Integer inventoryId) {
        inventoryService.deleteInventory(inventoryId);
        return ResponseEntity.noContent().build();
    }
}
