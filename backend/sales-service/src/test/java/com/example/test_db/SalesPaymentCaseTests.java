package com.example.test_db;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.times;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;
import java.util.List;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;

import com.example.test_db.dto.CustomerRequest;
import com.example.test_db.dto.MockPaymentWebhookRequest;
import com.example.test_db.dto.OrderItemRequest;
import com.example.test_db.dto.OrderRequest;
import com.example.test_db.dto.PaymentCaseRequest;
import com.example.test_db.exception.InvalidRequestException;
import com.example.test_db.exception.ResourceConflictException;
import com.example.test_db.inventory.InventoryOperationRejectedException;
import com.example.test_db.inventory.InventoryOperationOutbox;
import com.example.test_db.inventory.InventoryReservationClient;
import com.example.test_db.service.SalesManagementService;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:paymentcases;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "inventory.outbox.poll-interval-ms=60000",
        "payment.mock.enabled=true",
        "payment.mock.webhook-secret=development-only-mock-secret"
})
class SalesPaymentCaseTests {
    @Autowired private SalesManagementService salesService;
    @Autowired private InventoryOperationOutbox inventoryOperationOutbox;
    @Autowired private JdbcTemplate jdbcTemplate;
    @MockBean private InventoryReservationClient inventoryReservationClient;

    @org.junit.jupiter.api.BeforeEach
    void configureCatalogPrices() {
        org.mockito.Mockito.when(inventoryReservationClient.currentPrice(21)).thenReturn(new BigDecimal("20.00"));
        org.mockito.Mockito.when(inventoryReservationClient.currentPrice(22)).thenReturn(new BigDecimal("20.00"));
        org.mockito.Mockito.when(inventoryReservationClient.currentPrice(31)).thenReturn(new BigDecimal("25.00"));
    }

    @Test
    void customerReturnRequiresOwnershipAndInspection() throws Exception {
        var customer=salesService.createCustomer(new CustomerRequest("Returns","0908888777","Hue","returns@example.org"));
        jdbcTemplate.update("UPDATE customers SET user_id=42 WHERE customer_id=?",customer.customerId());
        var order=salesService.createOrder(new OrderRequest(customer.customerId(),List.of(new OrderItemRequest(31,2,new BigDecimal("25.00")))));
        var payment=salesService.createPayment(new com.example.test_db.dto.PaymentRequest(order.orderId(),new BigDecimal("50.00"),"BANK_TRANSFER","PENDING"));
        String event="return-line";
        salesService.processMockWebhook(new MockPaymentWebhookRequest(payment.paymentId(),event,"SUCCESS",sign(event+":"+payment.paymentId()+":SUCCESS")));
        var item=salesService.getOrderItems(order.orderId()).get(0);
        var request=new PaymentCaseRequest(payment.paymentId(),"RETURN",new BigDecimal("25.00"),"Damaged",item.orderItemId(),1);
        var http=new org.springframework.mock.web.MockHttpServletRequest();
        var context=org.springframework.web.context.request.RequestContextHolder.getRequestAttributes();
        org.springframework.web.context.request.RequestContextHolder.setRequestAttributes(new org.springframework.web.context.request.ServletRequestAttributes(http));
        try {
            http.addHeader("X-RetailCare-User-Id","43");
            http.addHeader("X-RetailCare-Role-Id","4");
            assertThatThrownBy(()->salesService.createPaymentCase(request)).isInstanceOf(RuntimeException.class);
            http.removeHeader("X-RetailCare-User-Id");
            http.addHeader("X-RetailCare-User-Id","42");
            int id=salesService.createPaymentCase(request).caseId();
            assertThat(salesService.getPaymentCasesForOrder(order.orderId())).hasSize(1);
            salesService.addCaseNote(id,"EVIDENCE","Photo reference 1");
            assertThatThrownBy(()->salesService.addCaseNote(id,"RECEIVED","not staff")).isInstanceOf(RuntimeException.class);
            http.removeHeader("X-RetailCare-Role-Id");
            http.addHeader("X-RetailCare-Role-Id","2");
            assertThatThrownBy(()->salesService.approvePaymentCase(id,true,"early")).isInstanceOf(ResourceConflictException.class);
            salesService.addCaseNote(id,"RECEIVED","arrived");
            salesService.addCaseNote(id,"RESTOCK","inspected");
            salesService.approvePaymentCase(id,true,"OK");
            assertThat(salesService.getPaymentCaseInventoryOperations(id).get(0).quantity()).isEqualTo(1);
        } finally {org.springframework.web.context.request.RequestContextHolder.setRequestAttributes(context);}
    }

    @Test
    void refundApprovalIsCappedAndRestockIsRecordedOnce() throws Exception {
        var customer = salesService.createCustomer(new CustomerRequest("Case Customer", "0900000000", "Da Nang", "case@example.com"));
        var order = salesService.createOrder(new OrderRequest(customer.customerId(), List.of(
                new OrderItemRequest(21, 1, new BigDecimal("40.00")),
                new OrderItemRequest(21, 2, new BigDecimal("20.00")),
                new OrderItemRequest(22, 1, new BigDecimal("20.00")))));
        var payment = salesService.createPayment(new com.example.test_db.dto.PaymentRequest(order.orderId(), new BigDecimal("100.00"), "BANK_TRANSFER", "PENDING"));
        var event = "case-event";
        payment = salesService.processMockWebhook(new MockPaymentWebhookRequest(payment.paymentId(), event, "SUCCESS", sign(event + ":" + payment.paymentId() + ":SUCCESS")));

        var first = salesService.createPaymentCase(new PaymentCaseRequest(payment.paymentId(), "REFUND", new BigDecimal("60.00"), "Partial return"));
        var restockVariant21 = "payment-case:" + first.caseId() + ":variant:21";
        var restockVariant22 = "payment-case:" + first.caseId() + ":variant:22";
        doThrow(new ResourceConflictException("Inventory restock failed: timeout"))
                .doNothing()
                .when(inventoryReservationClient).restock(restockVariant21, 1, 21, 3);

        assertThat(salesService.approvePaymentCase(first.caseId(), true, "Approved after review").restockedAt()).isNull();
        var operations = salesService.getPaymentCaseInventoryOperations(first.caseId());
        assertThat(operations).hasSize(2).extracting("status").containsOnly("PENDING");
        assertThat(operations).extracting("variantId").containsExactly(21, 22);
        assertThat(operations).extracting("quantity").containsExactly(3, 1);
        verify(inventoryReservationClient, times(0)).restock(
                org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.anyInt(),
                org.mockito.ArgumentMatchers.anyInt(),
                org.mockito.ArgumentMatchers.anyInt());

        inventoryOperationOutbox.processPendingOperations();
        assertThat(salesService.getPaymentCaseInventoryOperations(first.caseId()))
                .extracting("status").containsExactly("RETRY", "SUCCEEDED");
        assertThat(salesService.getPaymentCase(first.caseId()).restockedAt()).isNull();

        var retryId = jdbcTemplate.queryForObject(
                "SELECT operation_id FROM inventory_operations WHERE case_id = ? AND variant_id = 21",
                Long.class, first.caseId());
        jdbcTemplate.update(
                "UPDATE inventory_operations SET next_attempt_at = CURRENT_TIMESTAMP WHERE operation_id = ?",
                retryId);
        inventoryOperationOutbox.processPendingOperations();
        assertThat(salesService.getPaymentCaseInventoryOperations(first.caseId()))
                .extracting("status").containsOnly("SUCCEEDED");
        assertThat(salesService.getPaymentCase(first.caseId()).restockedAt()).isNotNull();
        verify(inventoryReservationClient, times(2)).restock(restockVariant21, 1, 21, 3);
        verify(inventoryReservationClient, times(1)).restock(restockVariant22, 1, 22, 1);

        var second = salesService.createPaymentCase(new PaymentCaseRequest(payment.paymentId(), "REFUND", new BigDecimal("50.00"), "Another request"));
        assertThatThrownBy(() -> salesService.approvePaymentCase(second.caseId(), true, "Too much"))
                .isInstanceOf(InvalidRequestException.class);
        assertThatThrownBy(() -> salesService.approvePaymentCase(first.caseId(), true, "Retry"))
                .hasMessageContaining("already been decided");
    }

    @Test
    void rejectedRestockCanBeRetriedThroughPaymentCaseOperations() throws Exception {
        var customer = salesService.createCustomer(new CustomerRequest("Retry Customer", "0900000001", "Da Nang", "retry-case@example.com"));
        var order = salesService.createOrder(new OrderRequest(customer.customerId(), List.of(
                new OrderItemRequest(31, 1, new BigDecimal("25.00")))));
        var payment = salesService.createPayment(new com.example.test_db.dto.PaymentRequest(
                order.orderId(), new BigDecimal("25.00"), "BANK_TRANSFER", "PENDING"));
        var event = "retry-case-event";
        payment = salesService.processMockWebhook(new MockPaymentWebhookRequest(
                payment.paymentId(), event, "SUCCESS",
                sign(event + ":" + payment.paymentId() + ":SUCCESS")));
        var paymentCase = salesService.createPaymentCase(new PaymentCaseRequest(
                payment.paymentId(), "RETURN", new BigDecimal("25.00"), "Return item",
                salesService.getOrderItems(order.orderId()).get(0).orderItemId(),1));
        jdbcTemplate.update("UPDATE return_lines SET disposition='RESTOCK' WHERE case_id=?",paymentCase.caseId());
        var idempotencyKey = "payment-case:" + paymentCase.caseId() + ":variant:31";
        doThrow(new InventoryOperationRejectedException("Inventory rejected restock"))
                .doNothing()
                .when(inventoryReservationClient).restock(idempotencyKey, 1, 31, 1);

        salesService.approvePaymentCase(paymentCase.caseId(), true, "Return approved");
        inventoryOperationOutbox.processPendingOperations();
        assertThat(salesService.getPaymentCaseInventoryOperations(paymentCase.caseId()))
                .extracting("status").containsExactly("FAILED");
        assertThat(salesService.getPaymentCase(paymentCase.caseId()).restockedAt()).isNull();

        var retried = salesService.retryPaymentCaseInventoryOperations(paymentCase.caseId());
        assertThat(retried).extracting("status").containsExactly("SUCCEEDED");
        assertThat(salesService.getPaymentCase(paymentCase.caseId()).restockedAt()).isNotNull();
        verify(inventoryReservationClient, times(2)).restock(idempotencyKey, 1, 31, 1);
    }

    private static String sign(String payload) throws Exception {
        var mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec("development-only-mock-secret".getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
    }
}
