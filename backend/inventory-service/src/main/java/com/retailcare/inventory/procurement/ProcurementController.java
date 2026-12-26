package com.retailcare.inventory.procurement;

import com.retailcare.inventory.security.InventoryActorInterceptor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController("procurementWorkflowController")
@RequestMapping("/api/procurement")
public class ProcurementController {
    private final ProcurementService service;
    public ProcurementController(ProcurementService service) { this.service = service; }
    @GetMapping("/suppliers")
    public List<Map<String, Object>> suppliers() { return service.suppliers(); }
    @PostMapping("/suppliers")
    public ResponseEntity<Map<String, Object>> createSupplier(@RequestBody ProcurementService.SupplierRequest request) { return ResponseEntity.status(HttpStatus.CREATED).body(service.createSupplier(request)); }
    @GetMapping("/purchase-orders")
    public List<Map<String, Object>> purchaseOrders() { return service.purchaseOrders(); }
    @PostMapping("/purchase-orders")
    public ResponseEntity<Map<String, Object>> createOrder(@RequestBody ProcurementService.PurchaseOrderRequest request) {
        // The creator is the signed-in user; a createdBy value in the body is ignored.
        var order = new ProcurementService.PurchaseOrderRequest(request.supplierId(), InventoryActorInterceptor.currentActor(), request.items(), request.warehouseId());
        return ResponseEntity.status(HttpStatus.CREATED).body(service.createOrder(order));
    }
}
