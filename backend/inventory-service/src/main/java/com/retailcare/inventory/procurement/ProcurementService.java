package com.retailcare.inventory.procurement;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import com.fasterxml.jackson.annotation.JsonAlias;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

@Service
public class ProcurementService {
    private final ProcurementRepository repository;

    public ProcurementService(ProcurementRepository repository) { this.repository = repository; }
    public List<Map<String, Object>> suppliers() { return repository.suppliers(); }
    public List<Map<String, Object>> purchaseOrders() { return repository.purchaseOrders(); }

    public Map<String, Object> createSupplier(SupplierRequest request) {
        if (request == null || request.name() == null || request.name().isBlank()) bad("Supplier name is required");
        int id = repository.createSupplier(request.name().trim(), clean(request.phone()), clean(request.email()), clean(request.address()));
        return repository.suppliers().stream().filter(row -> ((Number) row.get("supplier_id")).intValue() == id).findFirst().orElseThrow();
    }

    @Transactional
    public Map<String, Object> createOrder(PurchaseOrderRequest request) {
        if (request == null || request.supplierId() == null || !repository.supplierExists(request.supplierId())) bad("Supplier does not exist");
        if (request.items() == null || request.items().isEmpty()) bad("At least one purchase order item is required");
        if (request.warehouseId() != null && !repository.warehouseExists(request.warehouseId())) bad("Warehouse does not exist");
        BigDecimal total = BigDecimal.ZERO;
        for (PurchaseOrderItem item : request.items()) {
            if (item == null || item.variantId() == null || !repository.variantExists(item.variantId()) || item.quantity() == null || item.quantity() < 1 || item.unitPrice() == null || item.unitPrice().signum() < 0) bad("Each purchase order item requires an existing variant, positive quantity and non-negative unit price");
            total = total.add(item.unitPrice().multiply(BigDecimal.valueOf(item.quantity())));
        }
        int orderId = repository.createOrder(request.supplierId(), request.createdBy(), total);
        request.items().forEach(item -> repository.addItem(orderId, item.variantId(), item.quantity(), item.unitPrice()));
        if (request.warehouseId() != null) repository.recordWarehouse(orderId, request.createdBy(), request.warehouseId());
        return repository.purchaseOrders().stream().filter(row -> ((Number) row.get("purchase_order_id")).intValue() == orderId).findFirst().orElseThrow();
    }

    private static String clean(String value) { return value == null || value.isBlank() ? null : value.trim(); }
    private static void bad(String message) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
    public record SupplierRequest(String name, String phone, String email, String address) { }
    public record PurchaseOrderRequest(@JsonAlias("supplier_id") Integer supplierId, @JsonAlias("created_by") Integer createdBy, List<PurchaseOrderItem> items, @JsonAlias("warehouse_id") Integer warehouseId) { }
    public record PurchaseOrderItem(@JsonAlias("variant_id") Integer variantId, Integer quantity, @JsonAlias("unit_price") BigDecimal unitPrice) { }
}
