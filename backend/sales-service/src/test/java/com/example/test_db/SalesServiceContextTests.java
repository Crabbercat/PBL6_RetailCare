package com.example.test_db;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.util.List;

import com.example.test_db.dto.CustomerRequest;
import com.example.test_db.dto.OrderItemRequest;
import com.example.test_db.dto.OrderRequest;
import com.example.test_db.dto.PaymentRequest;
import com.example.test_db.dto.PaymentStatusRequest;
import com.example.test_db.dto.MockPaymentWebhookRequest;
import com.example.test_db.dto.ProductUnitRequest;
import com.example.test_db.dto.ProductUnitStatusRequest;
import com.example.test_db.dto.WarrantyRequest;
import com.example.test_db.exception.InvalidRequestException;
import com.example.test_db.exception.ResourceConflictException;
import com.example.test_db.inventory.InventoryReservationClient;
import com.example.test_db.repository.OrderItemRepository;
import com.example.test_db.service.SalesManagementService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;

@SpringBootTest(properties = {
		"spring.datasource.url=jdbc:h2:mem:sales;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
		"spring.datasource.username=sa",
		"spring.datasource.password=",
		"spring.datasource.driver-class-name=org.h2.Driver",
		"spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
		"spring.jpa.hibernate.ddl-auto=create-drop",
		"inventory.outbox.poll-interval-ms=60000",
		"payment.mock.enabled=true"
})
class SalesServiceContextTests {
	@Autowired
	private SalesManagementService salesService;

	@Autowired
	private OrderItemRepository orderItemRepository;

	@MockBean
	private InventoryReservationClient inventoryReservationClient;

	@org.junit.jupiter.api.BeforeEach
	void authenticateEmployee() {
		var mock = (org.springframework.mock.web.MockHttpServletRequest)
				((org.springframework.web.context.request.ServletRequestAttributes)
						org.springframework.web.context.request.RequestContextHolder.currentRequestAttributes()).getRequest();
		mock.addHeader("X-RetailCare-User-Id", "101");
		mock.addHeader("X-RetailCare-Role-Id", "1");
	}

	@org.junit.jupiter.api.BeforeEach
	void configureCatalogPrices() {
		org.mockito.Mockito.when(inventoryReservationClient.currentPrice(12)).thenReturn(new BigDecimal("125.50"));
		org.mockito.Mockito.when(inventoryReservationClient.currentPrice(13)).thenReturn(new BigDecimal("1.00"));
	}

	@Test
	@org.springframework.transaction.annotation.Transactional
	void directoryIsScopedBeforePaginationAndUnownedProfilesAreForbidden() {
		var other = salesService.createCustomer(
				new CustomerRequest("QA Other", "0901112223", "QA", "other@example.org"));
		var request = new org.springframework.mock.web.MockHttpServletRequest();
		request.addHeader("X-RetailCare-User-Id", "99991");
		request.addHeader("X-RetailCare-Role-Id", "4");
		var previous = org.springframework.web.context.request.RequestContextHolder.getRequestAttributes();
		try {
			org.springframework.web.context.request.RequestContextHolder.setRequestAttributes(
					new org.springframework.web.context.request.ServletRequestAttributes(request));
			assertThat(salesService.getCustomers(null, 1, 100)).isEmpty();
			var own = salesService.createCustomer(
					new CustomerRequest("QA Own", "0901112224", "QA", "own@example.org"));
			assertThat(salesService.getCustomers("QA", 1, 1)).containsExactly(own);
			assertThat(salesService.getCustomers(null, 2, 1)).isEmpty();
			assertThatThrownBy(() -> salesService.getCustomer(other.customerId()))
					.isInstanceOf(com.example.test_db.security.ForbiddenException.class);
		} finally {
			org.springframework.web.context.request.RequestContextHolder.setRequestAttributes(previous);
		}
	}

	@Test
	void completesSalesOrderPaymentAndWarrantyFlow() {
		var customer = salesService.createCustomer(
				new CustomerRequest("Nguyen Van A", "0901234567", "Da Nang", "a@example.com"));
		assertThat(salesService.getCustomers("Nguyen", 1, 20))
				.extracting("customerId")
				.contains(customer.customerId());

		var order = salesService.createOrder(new OrderRequest(
				customer.customerId(),
				List.of(new OrderItemRequest(12, 2, new BigDecimal("125.50")))));
		assertThat(order.totalAmount()).isEqualByComparingTo("251.00");

		assertThat(salesService.getOrders(customer.customerId(), "PENDING", 1, 20))
				.extracting("orderId")
				.contains(order.orderId());
		assertThat(salesService.getOrders(null, null, 1, 20))
				.extracting("orderId")
				.contains(order.orderId());
		assertThatThrownBy(() -> salesService.updateOrderStatus(order.orderId(), "COMPLETED"))
				.isInstanceOf(ResourceConflictException.class);
		assertThatThrownBy(() -> salesService.updateOrderStatus(order.orderId(), "NOT_A_STATUS"))
				.isInstanceOf(InvalidRequestException.class);
		assertThat(salesService.updateOrderStatus(order.orderId(), "CONFIRMED").status())
				.isEqualTo("CONFIRMED");
		assertThat(salesService.updateOrderStatus(order.orderId(), "PROCESSING").status())
				.isEqualTo("PROCESSING");
		assertThatThrownBy(() -> salesService.updateOrderStatus(order.orderId(), "CANCELLED"))
				.isInstanceOf(ResourceConflictException.class);

		var payment = salesService.createPayment(
				new PaymentRequest(order.orderId(), new BigDecimal("251.00"), "CASH", "PENDING"));
		assertThat(payment.paidAt()).isNull();
		assertThat(salesService.getPayment(payment.paymentId()).status()).isEqualTo("PENDING");
		var paymentId = payment.paymentId();
		assertThatThrownBy(() -> salesService.updatePaymentStatus(paymentId,
				new PaymentStatusRequest("SUCCESS", false)))
				.isInstanceOf(InvalidRequestException.class);
		var eventId = "evt-1";
		payment = salesService.processMockWebhook(new MockPaymentWebhookRequest(
				paymentId, eventId, "SUCCESS", sign(eventId + ":" + paymentId + ":SUCCESS")));
		assertThat(payment.paidAt()).isNotNull();
		assertThat(salesService.processMockWebhook(new MockPaymentWebhookRequest(
				paymentId, eventId, "SUCCESS", sign(eventId + ":" + paymentId + ":SUCCESS"))).status())
				.isEqualTo("SUCCESS");
		assertThatThrownBy(() -> salesService.updateOrderStatus(order.orderId(), "CANCELLED"))
				.isInstanceOf(ResourceConflictException.class);
		assertThatThrownBy(() -> salesService.updatePaymentStatus(paymentId,
				new PaymentStatusRequest("REFUNDED", false)))
				.isInstanceOf(InvalidRequestException.class);
		payment = salesService.updatePaymentStatus(paymentId,
				new PaymentStatusRequest("REFUNDED", true));
		assertThat(payment.status()).isEqualTo("REFUNDED");
		assertThatThrownBy(() -> salesService.updatePaymentStatus(paymentId,
				new PaymentStatusRequest("SUCCESS", false)))
				.isInstanceOf(InvalidRequestException.class);
		assertThat(salesService.updateOrderStatus(order.orderId(), "COMPLETED").status())
				.isEqualTo("COMPLETED");
		assertThatThrownBy(() -> salesService.updateOrderStatus(order.orderId(), "CANCELLED"))
				.isInstanceOf(ResourceConflictException.class);
		assertThat(salesService.getOrderPayments(order.orderId()))
				.extracting("paymentId")
				.contains(payment.paymentId());

		var cancellableOrder = salesService.createOrder(new OrderRequest(customer.customerId(),
				List.of(new OrderItemRequest(13, 1, new BigDecimal("1.00")))));
		var pendingPayment = salesService.createPayment(
				new PaymentRequest(cancellableOrder.orderId(), new BigDecimal("10.00"), "CASH", "PENDING"));
		assertThatThrownBy(() -> salesService.updateOrderStatus(cancellableOrder.orderId(), "CANCELLED"))
				.isInstanceOf(ResourceConflictException.class);
		salesService.updatePaymentStatus(pendingPayment.paymentId(),
				new PaymentStatusRequest("CANCELLED", false));
		assertThat(salesService.updateOrderStatus(cancellableOrder.orderId(), "CANCELLED").status())
				.isEqualTo("CANCELLED");

		var orderItemId = orderItemRepository.findAll().stream()
				.filter(item -> item.getOrder().getOrderId().equals(order.orderId()))
				.map(item -> item.getOrderItemId())
				.findFirst()
				.orElseThrow();
		assertThat(salesService.getOrderItem(orderItemId).orderId()).isEqualTo(order.orderId());

		var productUnit = salesService.registerProductUnit(
				new ProductUnitRequest(orderItemId, null, "SN-TEST-001"));
		assertThat(productUnit.customerId()).isEqualTo(customer.customerId());
		assertThat(salesService.getProductUnit("SN-TEST-001").unitId()).isEqualTo(productUnit.unitId());
		assertThat(salesService.getCustomerProductUnits(customer.customerId()))
				.extracting("unitId")
				.contains(productUnit.unitId());
		assertThat(salesService.getProductUnits(customer.customerId(), "SOLD", 1, 20))
				.extracting("unitId")
				.contains(productUnit.unitId());
		assertThatThrownBy(() -> salesService.updateProductUnitStatus(
				"SN-TEST-001", new ProductUnitStatusRequest("RETIRED", false, false)))
				.isInstanceOf(ResourceConflictException.class);
		assertThat(salesService.updateProductUnitStatus(
				"SN-TEST-001", new ProductUnitStatusRequest("RETURNED", false, false)).status())
				.isEqualTo("RETURNED");
		assertThatThrownBy(() -> salesService.updateProductUnitStatus(
				"SN-TEST-001", new ProductUnitStatusRequest("REGISTERED", false, false)))
				.isInstanceOf(ResourceConflictException.class);
		assertThat(salesService.updateProductUnitStatus(
				"SN-TEST-001", new ProductUnitStatusRequest("REGISTERED", true, false)).status())
				.isEqualTo("REGISTERED");
		assertThatThrownBy(() -> salesService.registerProductUnit(
				new ProductUnitRequest(orderItemId, null, "SN-TEST-001")))
				.isInstanceOf(ResourceConflictException.class);

		var warranty = salesService.createWarranty(new WarrantyRequest(
				productUnit.unitId(),
				"STANDARD",
				LocalDateTime.now(),
				LocalDateTime.now().plusYears(1),
				null));
		assertThat(warranty.status()).isEqualTo("PENDING");
		assertThat(salesService.getWarranties(productUnit.unitId(), customer.customerId(),
				"PENDING", 1, 20))
				.extracting("warrantyId")
				.contains(warranty.warrantyId());
		assertThat(salesService.updateWarrantyStatus(warranty.warrantyId(), "ACTIVE").status())
				.isEqualTo("ACTIVE");
		assertThatThrownBy(() -> salesService.updateWarrantyStatus(warranty.warrantyId(), "EXPIRED"))
				.isInstanceOf(ResourceConflictException.class);
		assertThat(salesService.updateWarrantyStatus(warranty.warrantyId(), "SUSPENDED").status())
				.isEqualTo("SUSPENDED");
		assertThatThrownBy(() -> salesService.updateWarrantyStatus(warranty.warrantyId(), "VOIDED"))
				.isInstanceOf(ResourceConflictException.class);
		assertThat(salesService.updateWarrantyStatus(warranty.warrantyId(), "ACTIVE").status())
				.isEqualTo("ACTIVE");
		assertThat(salesService.getWarrantyBySerialNumber("SN-TEST-001").warrantyId())
				.isEqualTo(warranty.warrantyId());

		var expiredWarranty = salesService.createWarranty(new WarrantyRequest(
				productUnit.unitId(),
				"STANDARD",
				LocalDateTime.now().minusYears(2),
				LocalDateTime.now().minusYears(1),
				null));
		assertThat(salesService.getWarranty(expiredWarranty.warrantyId()).status())
				.isEqualTo("EXPIRED");
	}

	private static String sign(String payload) {
		try {
			var mac = Mac.getInstance("HmacSHA256");
			mac.init(new SecretKeySpec("retailcare-local-secret".getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
			return HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
		} catch (Exception exception) {
			throw new IllegalStateException(exception);
		}
	}
}
