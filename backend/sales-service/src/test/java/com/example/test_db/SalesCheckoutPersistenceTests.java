package com.example.test_db;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;

import com.example.test_db.dto.CustomerRequest;
import com.example.test_db.dto.OrderItemRequest;
import com.example.test_db.dto.OrderRequest;
import com.example.test_db.dto.PaymentRequest;
import com.example.test_db.dto.PaymentStatusRequest;
import com.example.test_db.exception.ResourceConflictException;
import com.example.test_db.inventory.InventoryReservationClient;
import com.example.test_db.service.SalesManagementService;

@SpringBootTest(properties = {
		"spring.datasource.url=jdbc:h2:mem:checkout;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
		"spring.datasource.username=sa",
		"spring.datasource.password=",
		"spring.datasource.driver-class-name=org.h2.Driver",
		"spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
		"spring.jpa.hibernate.ddl-auto=create-drop",
		"payment.mock.enabled=false"
})
class SalesCheckoutPersistenceTests {

	@Autowired
	private SalesManagementService salesService;

	@MockBean
	private InventoryReservationClient inventoryClient;

	@Test
	void createsReservationBeforePendingPaymentAndUsesBackendOrderTotal() {
		var customer = customer();
		var key = UUID.randomUUID().toString();
		var order = salesService.createOrder(new OrderRequest(customer, List.of(
				new OrderItemRequest(501, 2, new BigDecimal("99.00"))), key));

		assertThat(salesService.updateOrderStatus(order.orderId(), "CONFIRMED").status()).isEqualTo("CONFIRMED");
		verify(inventoryClient).reserve(order.orderId(), 1, List.of(new OrderItemRequest(501, 2, new BigDecimal("99.00"))));
		var payment = salesService.createPayment(new PaymentRequest(order.orderId(), new BigDecimal("1.00"), "COD", "PENDING", key + "-payment"));

		assertThat(payment.amount()).isEqualByComparingTo("198.00");
		assertThat(payment.status()).isEqualTo("PENDING");
	}

	@Test
	void paymentFailureReleasesReservation() {
		var customer = customer();
		var order = salesService.createOrder(new OrderRequest(customer, List.of(new OrderItemRequest(502, 1, new BigDecimal("10.00"))), UUID.randomUUID().toString()));
		salesService.updateOrderStatus(order.orderId(), "CONFIRMED");
		var payment = salesService.createPayment(new PaymentRequest(order.orderId(), new BigDecimal("10.00"), "BANK_TRANSFER", "PENDING"));

		salesService.updatePaymentStatus(payment.paymentId(), new PaymentStatusRequest("FAILED", false));

		verify(inventoryClient).release(order.orderId());
	}

	@Test
	void retriesReuseOrderAndPayment() {
		var customer = customer();
		var key = UUID.randomUUID().toString();
		var request = new OrderRequest(customer, List.of(new OrderItemRequest(503, 1, new BigDecimal("12.00"))), key);
		var firstOrder = salesService.createOrder(request);
		var retriedOrder = salesService.createOrder(request);
		var firstPayment = salesService.createPayment(new PaymentRequest(firstOrder.orderId(), new BigDecimal("12.00"), "COD", "PENDING", key + "-payment"));
		var retriedPayment = salesService.createPayment(new PaymentRequest(firstOrder.orderId(), new BigDecimal("12.00"), "COD", "PENDING", key + "-payment"));

		assertThat(retriedOrder.orderId()).isEqualTo(firstOrder.orderId());
		assertThat(retriedPayment.paymentId()).isEqualTo(firstPayment.paymentId());
	}

	@Test
	void inventoryTimeoutLeavesOrderPending() {
		var customer = customer();
		var order = salesService.createOrder(new OrderRequest(customer, List.of(new OrderItemRequest(504, 1, new BigDecimal("5.00"))), UUID.randomUUID().toString()));
		doThrow(new ResourceConflictException("Inventory reservation failed: timeout"))
				.when(inventoryClient).reserve(order.orderId(), 1, List.of(new OrderItemRequest(504, 1, new BigDecimal("5.00"))));

		assertThatThrownBy(() -> salesService.updateOrderStatus(order.orderId(), "CONFIRMED"))
				.isInstanceOf(ResourceConflictException.class)
				.hasMessageContaining("timeout");
		assertThat(salesService.getOrder(order.orderId()).status()).isEqualTo("PENDING");
	}

	private int customer() {
		return salesService.createCustomer(new CustomerRequest("Checkout Customer", "0900000000", "Da Nang", "checkout@example.com")).customerId();
	}
}
