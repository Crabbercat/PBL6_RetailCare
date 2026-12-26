package com.retailcare.inventory.procurement;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ProcurementServiceTest {
    @Mock
    ProcurementRepository repository;

    @InjectMocks
    ProcurementService service;

    @Test
    void rejectsEmptyPurchaseOrder() {
        when(repository.supplierExists(7)).thenReturn(true);

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> service.createOrder(new ProcurementService.PurchaseOrderRequest(7, 2, List.of(), null)));

        assertEquals(400, error.getStatusCode().value());
    }

    @Test
    void rejectsUnknownVariantAndNegativePrice() {
        when(repository.supplierExists(7)).thenReturn(true);
        when(repository.variantExists(99)).thenReturn(false);

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> service.createOrder(new ProcurementService.PurchaseOrderRequest(7, 2,
                        List.of(new ProcurementService.PurchaseOrderItem(99, 2, BigDecimal.TEN)), null)));

        assertEquals(400, error.getStatusCode().value());
    }

    @Test
    void calculatesPurchaseOrderTotalFromItemsOnTheServer() {
        when(repository.supplierExists(7)).thenReturn(true);
        when(repository.variantExists(10)).thenReturn(true);
        when(repository.warehouseExists(3)).thenReturn(true);
        when(repository.createOrder(eq(7), eq(2), eq(new BigDecimal("25.00")))).thenReturn(41);
        when(repository.purchaseOrders()).thenReturn(List.of(Map.of("purchase_order_id", 41)));

        service.createOrder(new ProcurementService.PurchaseOrderRequest(7, 2, List.of(
                new ProcurementService.PurchaseOrderItem(10, 2, new BigDecimal("10.00")),
                new ProcurementService.PurchaseOrderItem(10, 1, new BigDecimal("5.00"))), 3));

        verify(repository).createOrder(7, 2, new BigDecimal("25.00"));
        verify(repository).addItem(41, 10, 2, new BigDecimal("10.00"));
        verify(repository).addItem(41, 10, 1, new BigDecimal("5.00"));
        verify(repository).recordWarehouse(41, 2, 3);
    }
}
