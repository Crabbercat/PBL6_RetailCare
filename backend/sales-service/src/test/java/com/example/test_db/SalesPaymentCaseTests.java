package com.example.test_db;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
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

import com.example.test_db.dto.CustomerRequest;
import com.example.test_db.dto.MockPaymentWebhookRequest;
import com.example.test_db.dto.OrderItemRequest;
import com.example.test_db.dto.OrderRequest;
import com.example.test_db.dto.PaymentCaseRequest;
import com.example.test_db.exception.InvalidRequestException;
import com.example.test_db.inventory.InventoryReservationClient;
import com.example.test_db.service.SalesManagementService;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:paymentcases;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop", "payment.mock.enabled=true"
})
class SalesPaymentCaseTests {
    @Autowired private SalesManagementService salesService;
    @MockBean private InventoryReservationClient inventoryReservationClient;

    @Test
    void refundApprovalIsCappedAndRestockIsRecordedOnce() throws Exception {
        var customer = salesService.createCustomer(new CustomerRequest("Case Customer", "0900000000", "Da Nang", "case@example.com"));
        var order = salesService.createOrder(new OrderRequest(customer.customerId(), List.of(new OrderItemRequest(21, 1, new BigDecimal("100.00")))));
        var payment = salesService.createPayment(new com.example.test_db.dto.PaymentRequest(order.orderId(), new BigDecimal("100.00"), "BANK_TRANSFER", "PENDING"));
        var event = "case-event";
        payment = salesService.processMockWebhook(new MockPaymentWebhookRequest(payment.paymentId(), event, "SUCCESS", sign(event + ":" + payment.paymentId() + ":SUCCESS")));

        var first = salesService.createPaymentCase(new PaymentCaseRequest(payment.paymentId(), "REFUND", new BigDecimal("60.00"), "Partial return"));
        assertThat(salesService.approvePaymentCase(first.caseId(), true, "Approved after review").restockedAt()).isNotNull();
        verify(inventoryReservationClient, times(1)).restock(org.mockito.ArgumentMatchers.anyInt(), org.mockito.ArgumentMatchers.anyList());

        var second = salesService.createPaymentCase(new PaymentCaseRequest(payment.paymentId(), "REFUND", new BigDecimal("50.00"), "Another request"));
        assertThatThrownBy(() -> salesService.approvePaymentCase(second.caseId(), true, "Too much"))
                .isInstanceOf(InvalidRequestException.class);
        assertThatThrownBy(() -> salesService.approvePaymentCase(first.caseId(), true, "Retry"))
                .hasMessageContaining("already been decided");
    }

    private static String sign(String payload) throws Exception {
        var mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec("development-only-mock-secret".getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
    }
}
