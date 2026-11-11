package com.retailcare.inventory.controller;

import com.retailcare.inventory.service.ResourceCrudService;
import com.retailcare.inventory.service.ResourceCrudService.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class ProcurementController {

    private final ResourceCrudService crudService;

    public ProcurementController(ResourceCrudService crudService) {
        this.crudService = crudService;
    }

    @GetMapping("/suppliers")
    public List<Map<String, Object>> listSuppliers() { return crudService.list(Resource.SUPPLIER); }
    @GetMapping("/suppliers/{id}")
    public Map<String, Object> getSupplier(@PathVariable long id) { return crudService.get(Resource.SUPPLIER, id); }
    @PostMapping("/suppliers")
    public ResponseEntity<Map<String, Object>> createSupplier(@RequestBody Map<String, Object> body) {
        return created(Resource.SUPPLIER, body);
    }
    @PutMapping("/suppliers/{id}")
    public Map<String, Object> updateSupplier(@PathVariable long id, @RequestBody Map<String, Object> body) {
        return crudService.update(Resource.SUPPLIER, id, body);
    }
    @DeleteMapping("/suppliers/{id}")
    public ResponseEntity<Void> deleteSupplier(@PathVariable long id) { return deleted(Resource.SUPPLIER, id); }

    @GetMapping("/purchase_orders")
    public List<Map<String, Object>> listPurchaseOrders() {
        return crudService.list(Resource.PURCHASE_ORDER);
    }
    @GetMapping("/purchase_orders/{id}")
    public Map<String, Object> getPurchaseOrder(@PathVariable long id) {
        return crudService.get(Resource.PURCHASE_ORDER, id);
    }
    @PostMapping("/purchase_orders")
    public ResponseEntity<Map<String, Object>> createPurchaseOrder(@RequestBody Map<String, Object> body) {
        return created(Resource.PURCHASE_ORDER, body);
    }
    @PutMapping("/purchase_orders/{id}")
    public Map<String, Object> updatePurchaseOrder(@PathVariable long id, @RequestBody Map<String, Object> body) {
        return crudService.update(Resource.PURCHASE_ORDER, id, body);
    }
    @DeleteMapping("/purchase_orders/{id}")
    public ResponseEntity<Void> deletePurchaseOrder(@PathVariable long id) {
        return deleted(Resource.PURCHASE_ORDER, id);
    }

    @GetMapping("/purchase_order_items")
    public List<Map<String, Object>> listPurchaseOrderItems() {
        return crudService.list(Resource.PURCHASE_ORDER_ITEM);
    }
    @GetMapping("/purchase_order_items/{id}")
    public Map<String, Object> getPurchaseOrderItem(@PathVariable long id) {
        return crudService.get(Resource.PURCHASE_ORDER_ITEM, id);
    }
    @PostMapping("/purchase_order_items")
    public ResponseEntity<Map<String, Object>> createPurchaseOrderItem(@RequestBody Map<String, Object> body) {
        return created(Resource.PURCHASE_ORDER_ITEM, body);
    }
    @PutMapping("/purchase_order_items/{id}")
    public Map<String, Object> updatePurchaseOrderItem(@PathVariable long id, @RequestBody Map<String, Object> body) {
        return crudService.update(Resource.PURCHASE_ORDER_ITEM, id, body);
    }
    @DeleteMapping("/purchase_order_items/{id}")
    public ResponseEntity<Void> deletePurchaseOrderItem(@PathVariable long id) {
        return deleted(Resource.PURCHASE_ORDER_ITEM, id);
    }

    private ResponseEntity<Map<String, Object>> created(Resource resource, Map<String, Object> body) {
        return ResponseEntity.status(HttpStatus.CREATED).body(crudService.create(resource, body));
    }

    private ResponseEntity<Void> deleted(Resource resource, long id) {
        crudService.delete(resource, id);
        return ResponseEntity.noContent().build();
    }
}
