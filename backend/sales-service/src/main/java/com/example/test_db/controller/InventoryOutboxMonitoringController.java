package com.example.test_db.controller;

import com.example.test_db.inventory.InventoryOutboxMonitoring;
import com.example.test_db.security.OwnershipGuard;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/outbox")
public class InventoryOutboxMonitoringController {
    private final InventoryOutboxMonitoring monitoring;
    private final OwnershipGuard ownership;

    public InventoryOutboxMonitoringController(InventoryOutboxMonitoring monitoring, OwnershipGuard ownership) {
        this.monitoring = monitoring;
        this.ownership = ownership;
    }

    @GetMapping("/monitoring")
    public InventoryOutboxMonitoring.Snapshot monitoring() {
        ownership.requireAuthenticatedStaff();
        return monitoring.snapshot();
    }
}
