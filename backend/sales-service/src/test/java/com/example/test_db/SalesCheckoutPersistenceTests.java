package com.example.test_db;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;

import com.example.test_db.dto.CustomerRequest;
import com.example.test_db.dto.CheckoutRequest;
import com.example.test_db.dto.OrderItemRequest;
import com.example.test_db.dto.OrderRequest;
import com.example.test_db.dto.PaymentRequest;
import com.example.test_db.dto.PaymentStatusRequest;
import com.example.test_db.exception.ResourceConflictException;
import com.example.test_db.inventory.InventoryOperationRejectedException;
import com.example.test_db.inventory.InventoryReservationClient;
import com.example.test_db.inventory.InventoryOperationOutbox;
import com.example.test_db.service.SalesManagementService;

@SpringBootTest(properties = {
		"spring.datasource.url=jdbc:h2:mem:checkout;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
		"spring.datasource.username=sa",
		"spring.datasource.password=",
		"spring.datasource.driver-class-name=org.h2.Driver",
		"spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
		"spring.jpa.hibernate.ddl-auto=create-drop",
		"inventory.outbox.poll-interval-ms=60000",
		"payment.mock.enabled=false"
})
class SalesCheckoutPersistenceTests {
    @Autowired
    private com.example.test_db.controller.DirectoryController directory;


	@Autowired
	private SalesManagementService salesService;

	@Autowired
	private JdbcTemplate jdbcTemplate;

	@Autowired
	private InventoryOperationOutbox inventoryOperationOutbox;

	@MockBean
	private InventoryReservationClient inventoryClient;

	@org.junit.jupiter.api.BeforeEach
	void configureCatalogPrices() {
		var staff = new org.springframework.mock.web.MockHttpServletRequest();
		staff.addHeader("X-RetailCare-User-Id", 1);
		staff.addHeader("X-RetailCare-Role-Id", 1);
		org.springframework.web.context.request.RequestContextHolder.setRequestAttributes(
				new org.springframework.web.context.request.ServletRequestAttributes(staff));
		org.mockito.Mockito.when(inventoryClient.currentPrice(501)).thenReturn(new BigDecimal("99.00"));
		org.mockito.Mockito.when(inventoryClient.currentPrice(502)).thenReturn(new BigDecimal("10.00"));
		org.mockito.Mockito.when(inventoryClient.currentPrice(503)).thenReturn(new BigDecimal("12.00"));
		org.mockito.Mockito.when(inventoryClient.currentPrice(504)).thenReturn(new BigDecimal("5.00"));
		org.mockito.Mockito.when(inventoryClient.currentPrice(505)).thenReturn(new BigDecimal("8.00"));
	}

	@Test
	void couponIsPricedOnServerAndConsumedOnce() {
		int customerId = customer();
		int userId = 987655;
		jdbcTemplate.update("UPDATE customers SET user_id = ? WHERE customer_id = ?", userId, customerId);
		var request = new org.springframework.mock.web.MockHttpServletRequest();
		request.addHeader("X-RetailCare-User-Id", userId);
		request.addHeader("X-RetailCare-Role-Id", 4);
		org.springframework.web.context.request.RequestContextHolder.setRequestAttributes(
				new org.springframework.web.context.request.ServletRequestAttributes(request));
		try {
			var key = UUID.randomUUID().toString();
			jdbcTemplate.update("INSERT INTO directory(kind,name,code,active,mode,amount,minimum,quota,starts,ends) VALUES('offers','Test','SAVE10',true,'PERCENT',10,1,1,CURRENT_DATE,CURRENT_DATE)");
            var command = new CheckoutRequest(List.of(new CheckoutRequest.Item(501, 2)), CheckoutRequest.Method.COD, " save10 ");
            var offer = directory.list("offers").stream().filter(row -> "SAVE10".equals(row.get("code"))).findFirst().orElseThrow();
            assertThat(((Number) offer.get("used")).intValue()).isZero();
            assertThat(((Number) offer.get("quota")).intValue()).isOne();
            var quote = salesService.quote(command);
			org.mockito.Mockito.when(inventoryClient.reserveCheckout(org.mockito.ArgumentMatchers.anyInt(),
					org.mockito.ArgumentMatchers.eq(1), org.mockito.ArgumentMatchers.anyList()))
					.thenReturn(java.time.LocalDateTime.now().plusMinutes(15));
			var checkout = salesService.checkout(key, command);
			int orderId = checkout.orderId();
			assertThat(checkout.paymentId()).isNull();
			assertThat(salesService.checkout(key, command).orderId()).isEqualTo(orderId);
			assertThat(checkout.totalAmount()).isEqualByComparingTo(quote);
            assertThat(quote).isEqualByComparingTo(inventoryClient.currentPrice(501).multiply(new BigDecimal("1.80")));
            assertThatThrownBy(() -> salesService.checkout(UUID.randomUUID().toString(),command))
                .isInstanceOf(com.example.test_db.exception.InvalidRequestException.class);
        } finally {
            org.springframework.web.context.request.RequestContextHolder.resetRequestAttributes();
        }
    }

    @Test
    void customerCheckoutReplaysAndCodCancellationRestocksCommittedItems() {
		int customerId = customer();
		int userId = 987654;
		jdbcTemplate.update("UPDATE customers SET user_id = ? WHERE customer_id = ?", userId, customerId);
		var request = new org.springframework.mock.web.MockHttpServletRequest();
		request.addHeader("X-RetailCare-User-Id", userId);
		request.addHeader("X-RetailCare-Role-Id", 4);
		org.springframework.web.context.request.RequestContextHolder.setRequestAttributes(
				new org.springframework.web.context.request.ServletRequestAttributes(request));
		try {
			var key = UUID.randomUUID().toString();
			var command = new CheckoutRequest(List.of(new CheckoutRequest.Item(501, 2)), CheckoutRequest.Method.COD);
			org.mockito.Mockito.when(inventoryClient.reserveCheckout(org.mockito.ArgumentMatchers.anyInt(),
					org.mockito.ArgumentMatchers.eq(1), org.mockito.ArgumentMatchers.anyList()))
					.thenReturn(java.time.LocalDateTime.now().plusMinutes(15));
			var checkout = salesService.checkout(key, command);
			int orderId = checkout.orderId();
			assertThat(checkout.paymentId()).isNull();
			assertThat(salesService.checkout(key, command).orderId()).isEqualTo(orderId);
			assertThatThrownBy(() -> salesService.checkout(key,
					new CheckoutRequest(command.items(), CheckoutRequest.Method.BANK_TRANSFER)))
					.isInstanceOf(ResourceConflictException.class);
			assertThatThrownBy(() -> salesService.updateOrderStatus(orderId, "CONFIRMED"))
					.isInstanceOf(com.example.test_db.security.ForbiddenException.class);
			dispatch(orderId, "ORDER_RESERVE");
			assertThat(salesService.checkoutStatus(orderId).paymentId()).isNull();
			dispatch(orderId, "PAYMENT_COMMIT");
			assertThat(salesService.checkoutStatus(orderId).paymentStatus()).isEqualTo("PENDING");
			assertThat(salesService.cancelCheckout(orderId).orderStatus()).isEqualTo("CANCELLING");
			dispatch(orderId, "CHECKOUT_RESTOCK");
			assertThat(salesService.cancelCheckout(orderId).orderStatus()).isEqualTo("CANCELLED");
			verify(inventoryClient).restock("checkout-restock:" + orderId + ":501", 1, 501, 2);
		} finally {
			org.springframework.web.context.request.RequestContextHolder.resetRequestAttributes();
		}
	}

	@org.junit.jupiter.params.ParameterizedTest
	@org.junit.jupiter.params.provider.ValueSource(strings = {"SUCCESS", "FAILED", "CANCELLED"})
	void staffHandlesCodDelivery(String outcome) {
		int customerId = customer();
		int userId = 990000 + customerId;
		jdbcTemplate.update("UPDATE customers SET user_id = ? WHERE customer_id = ?", userId, customerId);
		var request = new org.springframework.mock.web.MockHttpServletRequest();
		request.addHeader("X-RetailCare-User-Id", userId);
		request.addHeader("X-RetailCare-Role-Id", 4);
		org.springframework.web.context.request.RequestContextHolder.setRequestAttributes(
				new org.springframework.web.context.request.ServletRequestAttributes(request));
		try {
			org.mockito.Mockito.when(inventoryClient.reserveCheckout(org.mockito.ArgumentMatchers.anyInt(),
					org.mockito.ArgumentMatchers.eq(1), org.mockito.ArgumentMatchers.anyList()))
					.thenReturn(java.time.LocalDateTime.now().plusMinutes(15));
			int id = salesService.checkout(UUID.randomUUID().toString(),
					new CheckoutRequest(List.of(new CheckoutRequest.Item(501, 2)), CheckoutRequest.Method.COD)).orderId();
			dispatch(id, "ORDER_RESERVE");
			dispatch(id, "PAYMENT_COMMIT");
			int payment = salesService.checkoutStatus(id).paymentId();
			request.removeHeader("X-RetailCare-Role-Id");
			request.addHeader("X-RetailCare-Role-Id", 3);
			assertThatThrownBy(() -> salesService.updatePaymentStatus(payment, new PaymentStatusRequest("SUCCESS", false)))
					.isInstanceOf(ResourceConflictException.class);
			if (!outcome.equals("CANCELLED")) salesService.updateOrderStatus(id, "PROCESSING");
			assertThat(salesService.updatePaymentStatus(payment, new PaymentStatusRequest(outcome, false)).status()).isEqualTo(outcome);
			if (outcome.equals("SUCCESS")) {
				assertThat(salesService.updateOrderStatus(id, "COMPLETED").status()).isEqualTo("COMPLETED");
			} else {
				dispatch(id, "CHECKOUT_RESTOCK");
				assertThat(salesService.getOrder(id).status()).isEqualTo("CANCELLED");
			}
		} finally {
			org.springframework.web.context.request.RequestContextHolder.resetRequestAttributes();
		}
	}

	private void dispatch(int orderId, String type) {
		long operationId = jdbcTemplate.queryForObject(
				"SELECT operation_id FROM inventory_operations WHERE order_id = ? AND operation_type = ?",
				Long.class, orderId, type);
		assertThat(inventoryOperationOutbox.dispatchNow(operationId)).isTrue();
	}

	@Test
	void onlineCheckoutDoesNotInitializePaymentWhenStockIsRejected() {
		int customerId = customer();
		int userId = 987655;
		jdbcTemplate.update("UPDATE customers SET user_id = ? WHERE customer_id = ?", userId, customerId);
		var request = new org.springframework.mock.web.MockHttpServletRequest();
		request.addHeader("X-RetailCare-User-Id", userId);
		request.addHeader("X-RetailCare-Role-Id", 4);
		org.springframework.web.context.request.RequestContextHolder.setRequestAttributes(
				new org.springframework.web.context.request.ServletRequestAttributes(request));
		try {
			org.mockito.Mockito.when(inventoryClient.reserveCheckout(org.mockito.ArgumentMatchers.anyInt(),
					org.mockito.ArgumentMatchers.eq(1), org.mockito.ArgumentMatchers.anyList()))
					.thenThrow(new InventoryOperationRejectedException("Insufficient stock"));
			var result = salesService.checkout(UUID.randomUUID().toString(),
					new CheckoutRequest(List.of(new CheckoutRequest.Item(501, 1)), CheckoutRequest.Method.BANK_TRANSFER));
			long operationId = jdbcTemplate.queryForObject(
					"SELECT operation_id FROM inventory_operations WHERE order_id = ? AND operation_type = 'ORDER_RESERVE'",
					Long.class, result.orderId());
			inventoryOperationOutbox.dispatchNow(operationId);
			var checkout = salesService.checkoutStatus(result.orderId());
			assertThat(checkout.checkoutStatus()).isEqualTo("INVENTORY_FAILED");
			assertThat(checkout.paymentId()).isNull();
		} finally {
			org.springframework.web.context.request.RequestContextHolder.resetRequestAttributes();
		}
	}

	@Test
	void createsReservationBeforePendingPaymentAndUsesBackendOrderTotal() {
		var customer = customer();
		var key = UUID.randomUUID().toString();
		var order = salesService.createOrder(new OrderRequest(customer, List.of(
				new OrderItemRequest(501, 2, new BigDecimal("95.00"))), key));
		assertThat(order.totalAmount()).isEqualByComparingTo("198.00");

		assertThat(salesService.updateOrderStatus(order.orderId(), "CONFIRMED").status()).isEqualTo("CONFIRMED");
		verify(inventoryClient).reserve(order.orderId(), 1, List.of(new OrderItemRequest(501, 2, new BigDecimal("99.00"))));
		var payment = salesService.createPayment(new PaymentRequest(order.orderId(), new BigDecimal("1.00"), "COD", "PENDING", key + "-payment"));

		assertThat(payment.amount()).isEqualByComparingTo("198.00");
		assertThat(payment.status()).isEqualTo("PENDING");
	}

	@Test
	void paymentFailurePersistsAndRetriesInventoryReleaseAfterTimeout() {
		var customer = customer();
		var order = salesService.createOrder(new OrderRequest(customer, List.of(new OrderItemRequest(502, 1, new BigDecimal("10.00"))), UUID.randomUUID().toString()));
		salesService.updateOrderStatus(order.orderId(), "CONFIRMED");
		var payment = salesService.createPayment(new PaymentRequest(order.orderId(), new BigDecimal("10.00"), "BANK_TRANSFER", "PENDING"));
		doThrow(new ResourceConflictException("Inventory release failed: timeout"))
				.doNothing()
				.when(inventoryClient).release(order.orderId());

		assertThat(salesService.updatePaymentStatus(payment.paymentId(),
				new PaymentStatusRequest("FAILED", false)).status()).isEqualTo("FAILED");
		var operation = salesService.getInventoryOperations(order.orderId()).stream()
				.filter(item -> item.operationType().equals("PAYMENT_RELEASE"))
				.findFirst()
				.orElseThrow();
		assertThat(operation.status()).isEqualTo("RETRY");

		jdbcTemplate.update(
				"UPDATE inventory_operations SET next_attempt_at = CURRENT_TIMESTAMP WHERE operation_id = ?",
				operation.operationId());
		inventoryOperationOutbox.processPendingOperations();
		assertThat(salesService.getInventoryOperations(order.orderId()).stream()
				.filter(item -> item.operationType().equals("PAYMENT_RELEASE"))
				.findFirst().orElseThrow().status()).isEqualTo("SUCCEEDED");
		verify(inventoryClient, times(2)).release(order.orderId());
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
	void inventoryTimeoutPersistsOperationAndRetryCompletesOrderWithoutReleasingReservation() {
		var customer = customer();
		var order = salesService.createOrder(new OrderRequest(customer, List.of(new OrderItemRequest(504, 1, new BigDecimal("5.00"))), UUID.randomUUID().toString()));
		doThrow(new ResourceConflictException("Inventory reservation failed: timeout"))
				.doNothing()
				.when(inventoryClient).reserve(order.orderId(), 1, List.of(new OrderItemRequest(504, 1, new BigDecimal("5.00"))));

		assertThatThrownBy(() -> salesService.updateOrderStatus(order.orderId(), "CONFIRMED"))
				.isInstanceOf(ResourceConflictException.class)
				.hasMessageContaining("did not complete");
		assertThat(salesService.getOrder(order.orderId()).status()).isEqualTo("RESERVING");
		var operation = salesService.getInventoryOperations(order.orderId()).get(0);
		assertThat(operation.status()).isEqualTo("RETRY");
		assertThat(operation.attempts()).isEqualTo(1);
		assertThatThrownBy(() -> salesService.updateOrderStatus(order.orderId(), "CONFIRMED"))
				.isInstanceOf(ResourceConflictException.class);
		assertThat(salesService.getInventoryOperations(order.orderId())).hasSize(1);
		assertThat(salesService.getInventoryOperations(order.orderId()).get(0).attempts()).isEqualTo(1);

		jdbcTemplate.update(
				"UPDATE inventory_operations SET next_attempt_at = CURRENT_TIMESTAMP WHERE operation_id = ?",
				operation.operationId());
		inventoryOperationOutbox.processPendingOperations();
		assertThat(salesService.getOrder(order.orderId()).status()).isEqualTo("CONFIRMED");
		assertThat(salesService.getInventoryOperations(order.orderId()).get(0).status()).isEqualTo("SUCCEEDED");
		assertThat(salesService.getInventoryOperations(order.orderId()).get(0).attempts()).isEqualTo(2);
		assertThat(salesService.updateOrderStatus(order.orderId(), "CONFIRMED").status()).isEqualTo("CONFIRMED");
		verify(inventoryClient, times(2)).reserve(order.orderId(), 1,
				List.of(new OrderItemRequest(504, 1, new BigDecimal("5.00"))));
		verify(inventoryClient, never()).release(order.orderId());
	}

	@Test
	void rejectedReservationIsRecordedAndCanBeRetriedWithTheSameOperation() {
		var customer = customer();
		var order = salesService.createOrder(new OrderRequest(customer, List.of(
				new OrderItemRequest(505, 1, new BigDecimal("8.00"))), UUID.randomUUID().toString()));
		doThrow(new InventoryOperationRejectedException("Insufficient available inventory"))
				.doNothing()
				.when(inventoryClient).reserve(order.orderId(), 1,
						List.of(new OrderItemRequest(505, 1, new BigDecimal("8.00"))));

		assertThatThrownBy(() -> salesService.updateOrderStatus(order.orderId(), "CONFIRMED"))
				.isInstanceOf(ResourceConflictException.class);
		assertThat(salesService.getOrder(order.orderId()).status()).isEqualTo("PENDING");
		var failedOperation = salesService.getInventoryOperations(order.orderId()).get(0);
		assertThat(failedOperation.status()).isEqualTo("FAILED");
		assertThat(failedOperation.attempts()).isEqualTo(1);

		assertThat(salesService.updateOrderStatus(order.orderId(), "CONFIRMED").status()).isEqualTo("CONFIRMED");
		var retriedOperation = salesService.getInventoryOperations(order.orderId()).get(0);
		assertThat(retriedOperation.operationId()).isEqualTo(failedOperation.operationId());
		assertThat(retriedOperation.status()).isEqualTo("SUCCEEDED");
		assertThat(retriedOperation.attempts()).isEqualTo(2);
		verify(inventoryClient, times(2)).reserve(order.orderId(), 1,
				List.of(new OrderItemRequest(505, 1, new BigDecimal("8.00"))));
	}

	private int customer() {
		return salesService.createCustomer(new CustomerRequest("Checkout Customer", "0900000000", "Da Nang", "checkout@example.com")).customerId();
	}
}
