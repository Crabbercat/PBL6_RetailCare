package com.example.test_db.inventory;

public class InventoryOperationRejectedException extends RuntimeException {
    public InventoryOperationRejectedException(String message) {
        super(message);
    }
}
