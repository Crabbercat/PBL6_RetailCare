package com.example.test_db.service;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.HexFormat;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.example.test_db.dto.CustomerRequest;
import com.example.test_db.dto.CustomerResponse;
import com.example.test_db.dto.OrderItemRequest;
import com.example.test_db.dto.OrderItemResponse;
import com.example.test_db.dto.OrderRequest;
import com.example.test_db.dto.OrderResponse;
import com.example.test_db.dto.OrderStatusHistoryResponse;
import com.example.test_db.dto.PaymentRequest;
import com.example.test_db.dto.PaymentCaseRequest;
import com.example.test_db.dto.PaymentCaseResponse;
import com.example.test_db.dto.MockPaymentWebhookRequest;
import com.example.test_db.dto.PaymentResponse;
import com.example.test_db.dto.PaymentStatusRequest;
import com.example.test_db.dto.ProductUnitRequest;
import com.example.test_db.dto.ProductUnitResponse;
import com.example.test_db.dto.ProductUnitStatusRequest;
import com.example.test_db.dto.WarrantyRequest;
import com.example.test_db.dto.WarrantyResponse;
import com.example.test_db.entity.Customer;
import com.example.test_db.entity.OrderItem;
import com.example.test_db.entity.Payment;
import com.example.test_db.entity.ProductUnit;
import com.example.test_db.entity.SalesOrder;
import com.example.test_db.entity.Warranty;
import com.example.test_db.exception.InvalidRequestException;
import com.example.test_db.exception.ResourceConflictException;
import com.example.test_db.exception.ResourceNotFoundException;
import com.example.test_db.inventory.InventoryReservationClient;
import com.example.test_db.repository.CustomerRepository;
import com.example.test_db.repository.OrderItemRepository;
import com.example.test_db.repository.PaymentRepository;
import com.example.test_db.repository.ProductUnitRepository;
import com.example.test_db.repository.SalesOrderRepository;
import com.example.test_db.repository.WarrantyRepository;

@Service
@Transactional(readOnly = true)
public class SalesManagementService {
	private static final Set<String> ORDER_STATUSES =
			Set.of("PENDING", "CONFIRMED", "PROCESSING", "COMPLETED", "CANCELLED");
	private static final Set<String> PAYMENT_STATUSES =
			Set.of("PENDING", "SUCCESS", "FAILED", "CANCELLED", "REFUNDED");
	private static final Set<String> PRODUCT_UNIT_STATUSES =
			Set.of("REGISTERED", "SOLD", "RETURNED", "DEFECTIVE", "RETIRED");
	private static final Set<String> WARRANTY_STATUSES =
			Set.of("PENDING", "ACTIVE", "SUSPENDED", "EXPIRED", "VOIDED");

	private final CustomerRepository customerRepository;
	private final SalesOrderRepository orderRepository;
	private final OrderItemRepository orderItemRepository;
	private final PaymentRepository paymentRepository;
	private final ProductUnitRepository productUnitRepository;
	private final WarrantyRepository warrantyRepository;
	private final InventoryReservationClient inventoryReservationClient;
	private final JdbcTemplate jdbcTemplate;
	private final String mockWebhookSecret;
	private final boolean mockWebhookEnabled;

	public SalesManagementService(
			CustomerRepository customerRepository,
			SalesOrderRepository orderRepository,
			OrderItemRepository orderItemRepository,
			PaymentRepository paymentRepository,
			ProductUnitRepository productUnitRepository,
			WarrantyRepository warrantyRepository,
			InventoryReservationClient inventoryReservationClient,
			JdbcTemplate jdbcTemplate,
			@Value("${payment.mock.webhook-secret:retailcare-local-secret}") String mockWebhookSecret,
			@Value("${payment.mock.enabled:false}") boolean mockWebhookEnabled) {
		this.customerRepository = customerRepository;
		this.orderRepository = orderRepository;
		this.orderItemRepository = orderItemRepository;
		this.paymentRepository = paymentRepository;
		this.productUnitRepository = productUnitRepository;
		this.warrantyRepository = warrantyRepository;
		this.inventoryReservationClient = inventoryReservationClient;
		this.jdbcTemplate = jdbcTemplate;
		this.mockWebhookSecret = mockWebhookSecret;
		this.mockWebhookEnabled = mockWebhookEnabled;
	}

	public List<CustomerResponse> getCustomers(String keyword, int page, int size) {
		var pageable = PageRequest.of(page - 1, size, Sort.by("customerId").ascending());
		var customers = keyword == null || keyword.isBlank()
				? customerRepository.findAll(pageable)
				: customerRepository
						.findByFullnameContainingIgnoreCaseOrPhoneContainingIgnoreCaseOrEmailContainingIgnoreCase(
								keyword.trim(), keyword.trim(), keyword.trim(), pageable);
		return customers.map(this::toCustomerResponse).getContent();
	}

	@Transactional
	public CustomerResponse createCustomer(CustomerRequest request) {
		var customer = new Customer();
		applyCustomerRequest(customer, request);
		return toCustomerResponse(customerRepository.save(customer));
	}

	public CustomerResponse getCustomer(Integer customerId) {
		return toCustomerResponse(findCustomer(customerId));
	}

	@Transactional
	public CustomerResponse updateCustomer(Integer customerId, CustomerRequest request) {
		var customer = findCustomer(customerId);
		applyCustomerRequest(customer, request);
		return toCustomerResponse(customerRepository.save(customer));
	}

	@Transactional
	public void deleteCustomer(Integer customerId) {
		customerRepository.delete(findCustomer(customerId));
	}

	public List<ProductUnitResponse> getCustomerProductUnits(Integer customerId) {
		findCustomer(customerId);
		return productUnitRepository.findByCustomerCustomerId(customerId).stream()
				.map(this::toProductUnitResponse)
				.toList();
	}

	public List<OrderResponse> getOrders(Integer customerId, String status, int page, int size) {
		if (customerId != null) {
			findCustomer(customerId);
		}
		var pageable = PageRequest.of(page - 1, size, Sort.by("createdAt").descending());
		return orderRepository.search(customerId, normalizeFilter(status, ORDER_STATUSES, "order"), pageable)
				.map(this::toOrderResponse)
				.getContent();
	}

	@Transactional
	public OrderResponse createOrder(OrderRequest request) {
		var customer = findCustomer(request.customerId());
		var idempotencyKey = blankToNull(request.idempotencyKey());
		if (idempotencyKey != null) {
			var existing = orderRepository.findByIdempotencyKey(idempotencyKey);
			if (existing.isPresent()) {
				if (!existing.get().getCustomer().getCustomerId().equals(customer.getCustomerId())) {
					throw new ResourceConflictException("Checkout idempotency key belongs to another customer");
				}
				return toOrderResponse(existing.get());
			}
		}
		if (request.items() == null || request.items().isEmpty()) {
			throw new InvalidRequestException("An order must contain at least one item");
		}
		var groupedItems = new java.util.LinkedHashMap<Integer, OrderItemRequest>();
		for (var itemRequest : request.items()) {
			if (itemRequest == null || itemRequest.variantId() == null || itemRequest.variantId() < 1
					|| itemRequest.quantity() == null || itemRequest.quantity() < 1
					|| itemRequest.unitPrice() == null || itemRequest.unitPrice().signum() < 0) {
				throw new InvalidRequestException("Each order item requires a valid variant, positive quantity and non-negative price");
			}
			var previous = groupedItems.get(itemRequest.variantId());
			var quantity = previous == null ? itemRequest.quantity() : previous.quantity() + itemRequest.quantity();
			groupedItems.put(itemRequest.variantId(), new OrderItemRequest(itemRequest.variantId(), quantity, itemRequest.unitPrice()));
		}
		var order = new SalesOrder();
		order.setCustomer(customer);
		order.setWarehouseId(request.warehouseId() == null ? 1 : request.warehouseId());
		order.setCreatedAt(LocalDateTime.now());
		order.setStatus("PENDING");
		order.setTotalAmount(BigDecimal.ZERO);
		order.setIdempotencyKey(idempotencyKey);
		order = orderRepository.save(order);

		var total = BigDecimal.ZERO;
		for (OrderItemRequest itemRequest : groupedItems.values()) {
				var item = new OrderItem();
				item.setOrder(order);
				item.setVariantId(itemRequest.variantId());
				item.setQuantity(itemRequest.quantity());
				item.setUnitPrice(itemRequest.unitPrice());
				var subtotal = itemRequest.unitPrice()
						.multiply(BigDecimal.valueOf(itemRequest.quantity()));
				item.setSubtotal(subtotal);
				orderItemRepository.save(item);
				total = total.add(subtotal);
		}

		order.setTotalAmount(total);
		return toOrderResponse(orderRepository.save(order));
	}

	public OrderResponse getOrder(Integer orderId) {
		return toOrderResponse(findOrder(orderId));
	}

	public List<OrderStatusHistoryResponse> getOrderStatusHistory(Integer orderId) {
		findOrder(orderId);
		return jdbcTemplate.query(
				"SELECT history_id, order_id, from_status, to_status, reason, created_at " +
						"FROM order_status_history WHERE order_id = ? ORDER BY created_at ASC, history_id ASC",
				(rs, rowNum) -> new OrderStatusHistoryResponse(
						rs.getInt("history_id"),
						rs.getInt("order_id"),
						rs.getString("from_status"),
						rs.getString("to_status"),
						rs.getString("reason"),
						rs.getTimestamp("created_at").toLocalDateTime()),
				orderId);
	}

	@Transactional
	public OrderResponse updateOrderStatus(Integer orderId, String status) {
		var order = findOrder(orderId);
		var targetStatus = normalizeStatus(status, ORDER_STATUSES, "order");
		var currentStatus = normalizeStatus(order.getStatus(), ORDER_STATUSES, "order");
		if (!isValidOrderTransition(currentStatus, targetStatus)) {
			throw new ResourceConflictException(
					"Order cannot transition from " + currentStatus + " to " + targetStatus);
		}
		if ("CONFIRMED".equals(targetStatus)) {
			var items = orderItemRepository.findByOrderOrderId(orderId);
			inventoryReservationClient.reserve(orderId, order.getWarehouseId(), items.stream()
					.map(item -> new OrderItemRequest(item.getVariantId(), item.getQuantity(), item.getUnitPrice()))
					.toList());
		}
		if ("CANCELLED".equals(targetStatus)
				&& paymentRepository.existsByOrderOrderIdAndStatusIn(
						orderId, List.of("PENDING", "SUCCESS", "PAID"))) {
			throw new ResourceConflictException(
					"Cancel or refund outstanding payments before cancelling the order");
		}
		if ("CANCELLED".equals(targetStatus)) {
			inventoryReservationClient.release(orderId);
		}
		if ("COMPLETED".equals(targetStatus)
				&& !paymentRepository.existsByOrderOrderIdAndStatusIn(orderId, List.of("SUCCESS", "PAID", "REFUNDED"))) {
			throw new ResourceConflictException("Order can only be completed after successful payment");
		}
		if ("COMPLETED".equals(targetStatus)) {
			inventoryReservationClient.commit(orderId);
		}
		order.setStatus(targetStatus);
		recordOrderStatus(orderId, currentStatus, targetStatus, null);
		return toOrderResponse(orderRepository.save(order));
	}

	public List<PaymentResponse> getOrderPayments(Integer orderId) {
		findOrder(orderId);
		return paymentRepository.findByOrderOrderIdOrderByPaidAtDesc(orderId).stream()
				.map(this::toPaymentResponse)
				.toList();
	}

	public PaymentResponse getPayment(Integer paymentId) {
		var payment = paymentRepository.findById(paymentId)
				.orElseThrow(() -> new ResourceNotFoundException("Payment", paymentId));
		return toPaymentResponse(payment);
	}

	@Transactional
	public PaymentResponse updatePaymentStatus(Integer paymentId, PaymentStatusRequest request) {
		return applyPaymentStatus(paymentId, request, false);
	}

	private PaymentResponse applyPaymentStatus(Integer paymentId, PaymentStatusRequest request, boolean providerConfirmed) {
		var payment = paymentRepository.findById(paymentId)
				.orElseThrow(() -> new ResourceNotFoundException("Payment", paymentId));
		var currentStatus = normalizePaymentStatus(payment.getStatus());
		var targetStatus = normalizeStatus(request.status(), PAYMENT_STATUSES, "payment");
		if ("SUCCESS".equals(targetStatus) && !providerConfirmed) {
			throw new InvalidRequestException("Payment SUCCESS requires provider confirmation");
		}
		boolean validTransition = "PENDING".equals(currentStatus)
				&& Set.of("SUCCESS", "FAILED", "CANCELLED").contains(targetStatus)
				|| "SUCCESS".equals(currentStatus) && "REFUNDED".equals(targetStatus);
		if (!validTransition) {
			throw new ResourceConflictException(
					"Payment cannot transition from " + currentStatus + " to " + targetStatus);
		}
		if ("REFUNDED".equals(targetStatus) && !request.refundConfirmed()) {
			throw new InvalidRequestException(
					"refundConfirmed must be true after the payment provider confirms a successful refund");
		}
		payment.setStatus(targetStatus);
		if ("SUCCESS".equals(targetStatus)) {
			payment.setPaidAt(LocalDateTime.now());
			payment.setProvider("MOCK");
			payment.setProviderTransactionId("MOCK-" + payment.getPaymentId());
			inventoryReservationClient.commit(payment.getOrder().getOrderId());
		}
		if (Set.of("FAILED", "CANCELLED").contains(targetStatus)) {
			inventoryReservationClient.release(payment.getOrder().getOrderId());
		}
		payment.setUpdatedAt(LocalDateTime.now());
		return toPaymentResponse(paymentRepository.save(payment));
	}

	@Transactional
	public PaymentResponse processMockWebhook(MockPaymentWebhookRequest request) {
		if (!mockWebhookEnabled) {
			throw new InvalidRequestException("Mock payment webhook is disabled");
		}
		var payload = request.eventId() + ":" + request.paymentId() + ":"
				+ request.status().trim().toUpperCase(Locale.ROOT);
		if (!MessageDigest.isEqual(sign(payload).getBytes(StandardCharsets.UTF_8),
				request.signature().trim().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8))) {
			throw new InvalidRequestException("Invalid mock payment webhook signature");
		}
		return applyPaymentStatus(request.paymentId(),
				new PaymentStatusRequest(request.status(), false), true);
	}

	private String sign(String payload) {
		try {
			var mac = Mac.getInstance("HmacSHA256");
			mac.init(new SecretKeySpec(mockWebhookSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
			return HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
		} catch (Exception exception) {
			throw new IllegalStateException("Unable to sign mock payment webhook", exception);
		}
	}

	@Transactional
	public PaymentResponse createPayment(PaymentRequest request) {
		var initialStatus = normalizeStatus(request.status(), PAYMENT_STATUSES, "payment");
		if (!"PENDING".equals(initialStatus)) {
			throw new InvalidRequestException("New payments must start with PENDING status");
		}
		var payment = new Payment();
		var order = findOrder(request.orderId());
		if (order.getTotalAmount() == null || order.getTotalAmount().signum() <= 0) {
			throw new InvalidRequestException("Payment cannot be created for an empty order");
		}
		payment.setOrder(order);
		// The order total is calculated by the backend; the request amount is not authoritative.
		payment.setAmount(order.getTotalAmount());
		payment.setMethod(request.method().trim());
		payment.setStatus(initialStatus);
		payment.setProvider("MOCK");
		payment.setIdempotencyKey(blankToNull(request.idempotencyKey()));
		if (payment.getIdempotencyKey() != null) {
			var existing = paymentRepository.findByIdempotencyKey(payment.getIdempotencyKey());
			if (existing.isPresent()) {
				if (!existing.get().getOrder().getOrderId().equals(order.getOrderId())) {
					throw new ResourceConflictException("Payment idempotency key belongs to another order");
				}
				return toPaymentResponse(existing.get());
			}
		}
		var paidAmount = paymentRepository.findByOrderOrderIdOrderByPaidAtDesc(request.orderId()).stream()
				.filter(item -> Set.of("PENDING", "SUCCESS", "PAID").contains(normalizePaymentStatus(item.getStatus())))
				.map(Payment::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
		if (paidAmount.add(payment.getAmount()).compareTo(payment.getOrder().getTotalAmount()) > 0) {
			throw new InvalidRequestException("Payment total cannot exceed order total");
		}
		payment.setUpdatedAt(LocalDateTime.now());
		return toPaymentResponse(paymentRepository.save(payment));
	}

	@Transactional
	public PaymentCaseResponse createPaymentCase(PaymentCaseRequest request) {
		var payment = paymentRepository.findById(request.paymentId())
				.orElseThrow(() -> new ResourceNotFoundException("Payment", request.paymentId()));
		var type = normalizeStatus(request.type(), Set.of("RETURN", "REFUND", "DISPUTE"), "payment case");
		if (request.amount().compareTo(payment.getAmount()) > 0) {
			throw new InvalidRequestException("Case amount cannot exceed payment amount");
		}
		KeyHolder keyHolder = new GeneratedKeyHolder();
		jdbcTemplate.update(connection -> {
			var statement = connection.prepareStatement(
					"INSERT INTO payment_cases (order_id, payment_id, type, status, amount, reason) VALUES (?, ?, ?, 'REQUESTED', ?, ?)",
					new String[]{"case_id"});
			statement.setInt(1, payment.getOrder().getOrderId());
			statement.setInt(2, payment.getPaymentId());
			statement.setString(3, type);
			statement.setBigDecimal(4, request.amount());
			statement.setString(5, request.reason().trim());
			return statement;
		}, keyHolder);
		var caseId = keyHolder.getKey().intValue();
		return getPaymentCase(caseId);
	}

	@Transactional
	public PaymentCaseResponse approvePaymentCase(Integer caseId, boolean approved, String decisionReason) {
		var current = jdbcTemplate.queryForObject(
				"SELECT case_id, order_id, payment_id, type, status, amount, reason, created_at, approved_at, decision_reason, restocked_at FROM payment_cases WHERE case_id = ? FOR UPDATE",
				(rs, rowNum) -> new PaymentCaseResponse(rs.getInt("case_id"), rs.getInt("order_id"),
						(rs.getObject("payment_id") == null ? null : rs.getInt("payment_id")), rs.getString("type"),
						rs.getString("status"), rs.getBigDecimal("amount"), rs.getString("reason"),
						rs.getTimestamp("created_at").toLocalDateTime(),
						rs.getTimestamp("approved_at") == null ? null : rs.getTimestamp("approved_at").toLocalDateTime(),
						rs.getString("decision_reason"),
						rs.getTimestamp("restocked_at") == null ? null : rs.getTimestamp("restocked_at").toLocalDateTime()),
				caseId);
		if (!"REQUESTED".equals(current.status())) {
			throw new ResourceConflictException("Payment case has already been decided");
		}
		if (approved && "REFUND".equals(current.type()) && current.paymentId() != null) {
			var refundedAmount = jdbcTemplate.queryForObject(
					"SELECT COALESCE(SUM(amount), 0) FROM payment_cases WHERE payment_id = ? AND type = 'REFUND' AND status = 'APPROVED' AND case_id <> ?",
					BigDecimal.class, current.paymentId(), caseId);
			var payment = paymentRepository.findById(current.paymentId()).orElseThrow();
			if (refundedAmount.add(current.amount()).compareTo(payment.getAmount()) > 0) {
				throw new InvalidRequestException("Approved refunds cannot exceed the paid amount");
			}
		}
		var status = approved ? "APPROVED" : "REJECTED";
		jdbcTemplate.update("UPDATE payment_cases SET status = ?, approved_at = CURRENT_TIMESTAMP, decision_reason = ? WHERE case_id = ?",
				status, blankToNull(decisionReason), caseId);
		if (approved && Set.of("REFUND", "RETURN").contains(current.type()) && current.paymentId() != null) {
			var payment = paymentRepository.findById(current.paymentId()).orElseThrow();
			if ("REFUND".equals(current.type()) && "SUCCESS".equals(normalizePaymentStatus(payment.getStatus()))) {
				payment.setStatus("REFUNDED");
				payment.setUpdatedAt(LocalDateTime.now());
				paymentRepository.save(payment);
				inventoryReservationClient.release(payment.getOrder().getOrderId());
			}
			if ("SUCCESS".equals(normalizePaymentStatus(payment.getStatus()))
					|| "REFUNDED".equals(normalizePaymentStatus(payment.getStatus()))) {
				var restockAlreadyRecorded = jdbcTemplate.queryForObject(
						"SELECT COUNT(*) FROM payment_cases WHERE payment_id = ? AND type IN ('RETURN', 'REFUND') AND status = 'APPROVED' AND restocked_at IS NOT NULL",
						Integer.class, payment.getPaymentId()) > 0;
				if (restockAlreadyRecorded) {
					return getPaymentCase(caseId);
				}
				inventoryReservationClient.restock(payment.getOrder().getWarehouseId(),
						orderItemRepository.findByOrderOrderId(payment.getOrder().getOrderId()).stream()
								.map(item -> new OrderItemRequest(item.getVariantId(), item.getQuantity(), item.getUnitPrice()))
								.toList());
				jdbcTemplate.update("UPDATE payment_cases SET restocked_at = CURRENT_TIMESTAMP WHERE case_id = ?", caseId);
			}
		}
		return getPaymentCase(caseId);
	}

	public PaymentCaseResponse getPaymentCase(Integer caseId) {
		try {
			return jdbcTemplate.queryForObject(
				"SELECT case_id, order_id, payment_id, type, status, amount, reason, created_at, approved_at, decision_reason, restocked_at FROM payment_cases WHERE case_id = ?",
				(rs, rowNum) -> new PaymentCaseResponse(rs.getInt("case_id"), rs.getInt("order_id"),
						(rs.getObject("payment_id") == null ? null : rs.getInt("payment_id")), rs.getString("type"),
						rs.getString("status"), rs.getBigDecimal("amount"), rs.getString("reason"),
						rs.getTimestamp("created_at").toLocalDateTime(),
						rs.getTimestamp("approved_at") == null ? null : rs.getTimestamp("approved_at").toLocalDateTime(),
						rs.getString("decision_reason"),
						rs.getTimestamp("restocked_at") == null ? null : rs.getTimestamp("restocked_at").toLocalDateTime()),
				caseId);
		} catch (EmptyResultDataAccessException exception) {
			throw new ResourceNotFoundException("Payment case", caseId);
		}
	}

	public List<PaymentCaseResponse> getPaymentCasesForOrder(Integer orderId) {
		findOrder(orderId);
		return jdbcTemplate.query(
				"SELECT case_id, order_id, payment_id, type, status, amount, reason, created_at, approved_at, decision_reason, restocked_at FROM payment_cases WHERE order_id = ? ORDER BY created_at DESC, case_id DESC",
				(rs, rowNum) -> new PaymentCaseResponse(rs.getInt("case_id"), rs.getInt("order_id"),
						(rs.getObject("payment_id") == null ? null : rs.getInt("payment_id")), rs.getString("type"),
						rs.getString("status"), rs.getBigDecimal("amount"), rs.getString("reason"),
						rs.getTimestamp("created_at").toLocalDateTime(),
						rs.getTimestamp("approved_at") == null ? null : rs.getTimestamp("approved_at").toLocalDateTime(),
						rs.getString("decision_reason"),
						rs.getTimestamp("restocked_at") == null ? null : rs.getTimestamp("restocked_at").toLocalDateTime()),
				orderId);
	}

	public List<PaymentCaseResponse> getPaymentCases() {
		return jdbcTemplate.query(
				"SELECT case_id, order_id, payment_id, type, status, amount, reason, created_at, approved_at, decision_reason, restocked_at FROM payment_cases ORDER BY created_at DESC, case_id DESC",
				(rs, rowNum) -> new PaymentCaseResponse(rs.getInt("case_id"), rs.getInt("order_id"),
						(rs.getObject("payment_id") == null ? null : rs.getInt("payment_id")), rs.getString("type"),
						rs.getString("status"), rs.getBigDecimal("amount"), rs.getString("reason"),
						rs.getTimestamp("created_at").toLocalDateTime(),
						rs.getTimestamp("approved_at") == null ? null : rs.getTimestamp("approved_at").toLocalDateTime(),
						rs.getString("decision_reason"),
						rs.getTimestamp("restocked_at") == null ? null : rs.getTimestamp("restocked_at").toLocalDateTime()));
	}

	private void recordOrderStatus(Integer orderId, String fromStatus, String toStatus, String reason) {
		jdbcTemplate.update("INSERT INTO order_status_history (order_id, from_status, to_status, reason) VALUES (?, ?, ?, ?)",
				orderId, fromStatus, toStatus, reason);
	}

	public List<ProductUnitResponse> getProductUnits(
			Integer customerId, String status, int page, int size) {
		if (customerId != null) {
			findCustomer(customerId);
		}
		var normalizedStatus = normalizeFilter(status, PRODUCT_UNIT_STATUSES, "product unit");
		var pageable = PageRequest.of(page - 1, size, Sort.by("unitId").descending());
		return productUnitRepository.search(customerId, normalizedStatus, pageable)
				.map(this::toProductUnitResponse)
				.getContent();
	}

	@Transactional
	public ProductUnitResponse registerProductUnit(ProductUnitRequest request) {
		if (productUnitRepository.existsBySerialNumber(request.serialNumber().trim())) {
			throw new ResourceConflictException("Serial number is already registered");
		}

		var orderItem = orderItemRepository.findById(request.orderItemId())
				.orElseThrow(() -> new ResourceNotFoundException("Order item", request.orderItemId()));
		var registeredUnits = productUnitRepository.countByOrderItemOrderItemId(orderItem.getOrderItemId());
		if (orderItem.getQuantity() != null && registeredUnits >= orderItem.getQuantity()) {
			throw new ResourceConflictException("All units for this order item are already registered");
		}

		var customerId = request.customerId() == null
				? orderItem.getOrder().getCustomer().getCustomerId()
				: request.customerId();
		var customer = findCustomer(customerId);
		var productUnit = new ProductUnit();
		productUnit.setOrderItem(orderItem);
		productUnit.setCustomer(customer);
		productUnit.setSerialNumber(request.serialNumber().trim());
		productUnit.setSoldAt(LocalDateTime.now());
		productUnit.setStatus("SOLD");
		try {
			return toProductUnitResponse(productUnitRepository.saveAndFlush(productUnit));
		} catch (DataIntegrityViolationException exception) {
			throw new ResourceConflictException("Serial number is already registered");
		}
	}

	@Transactional
	public ProductUnitResponse updateProductUnitStatus(
			String serialNumber, ProductUnitStatusRequest request) {
		var normalizedSerialNumber = serialNumber.trim();
		var productUnit = productUnitRepository.findBySerialNumber(normalizedSerialNumber)
				.orElseThrow(() -> new ResourceNotFoundException("Product unit", normalizedSerialNumber));
		var currentStatus = normalizeStatus(productUnit.getStatus(), PRODUCT_UNIT_STATUSES, "product unit");
		var targetStatus = normalizeStatus(request.status(), PRODUCT_UNIT_STATUSES, "product unit");
		if ("RETURNED".equals(currentStatus) && "REGISTERED".equals(targetStatus)
				&& !request.inspectionPassed()) {
			throw new ResourceConflictException("A returned unit must pass inspection before resale");
		}
		if ("RETIRED".equals(targetStatus) && !request.retirementApproved()) {
			throw new ResourceConflictException("Retirement requires business approval");
		}
		boolean validTransition = "REGISTERED".equals(currentStatus) && "SOLD".equals(targetStatus)
				|| "SOLD".equals(currentStatus)
						&& Set.of("RETURNED", "DEFECTIVE").contains(targetStatus)
				|| "RETURNED".equals(currentStatus) && "REGISTERED".equals(targetStatus)
				|| Set.of("REGISTERED", "RETURNED", "DEFECTIVE").contains(currentStatus)
						&& "RETIRED".equals(targetStatus);
		if (!validTransition) {
			throw new ResourceConflictException(
					"Product unit cannot transition from " + currentStatus + " to " + targetStatus);
		}
		productUnit.setStatus(targetStatus);
		if ("SOLD".equals(targetStatus)) {
			productUnit.setSoldAt(LocalDateTime.now());
		}
		return toProductUnitResponse(productUnitRepository.save(productUnit));
	}

	public ProductUnitResponse getProductUnit(String serialNumber) {
		var normalizedSerialNumber = serialNumber.trim();
		return productUnitRepository.findBySerialNumber(normalizedSerialNumber)
				.map(this::toProductUnitResponse)
				.orElseThrow(() -> new ResourceNotFoundException("Product unit", normalizedSerialNumber));
	}

	public OrderItemResponse getOrderItem(Integer orderItemId) {
		var item = orderItemRepository.findDetailedById(orderItemId)
				.orElseThrow(() -> new ResourceNotFoundException("Order item", orderItemId));
		return new OrderItemResponse(item.getOrderItemId(), item.getOrder().getOrderId(),
				item.getVariantId(), item.getQuantity(), item.getUnitPrice(), item.getSubtotal());
	}

	@Transactional
	public List<WarrantyResponse> getWarranties(
			Integer unitId, Integer customerId, String status, int page, int size) {
		if (unitId != null && productUnitRepository.findById(unitId).isEmpty()) {
			throw new ResourceNotFoundException("Product unit", unitId);
		}
		if (customerId != null) {
			findCustomer(customerId);
		}
		var normalizedStatus = normalizeFilter(status, WARRANTY_STATUSES, "warranty");
		expireEndedWarranties();
		var pageable = PageRequest.of(page - 1, size, Sort.by("warrantyId").descending());
		return warrantyRepository.search(unitId, customerId, normalizedStatus, pageable)
				.map(this::toWarrantyResponse)
				.getContent();
	}

	@Transactional
	public WarrantyResponse getWarranty(Integer warrantyId) {
		expireEndedWarranties();
		var warranty = warrantyRepository.findById(warrantyId)
				.orElseThrow(() -> new ResourceNotFoundException("Warranty", warrantyId));
		return toWarrantyResponse(warranty);
	}

	@Transactional
	public WarrantyResponse getWarrantyBySerialNumber(String serialNumber) {
		expireEndedWarranties();
		var normalizedSerialNumber = serialNumber.trim();
		return warrantyRepository.findFirstByUnitSerialNumberOrderByStartDateDesc(normalizedSerialNumber)
				.map(this::toWarrantyResponse)
				.orElseThrow(() -> new ResourceNotFoundException("Warranty", normalizedSerialNumber));
	}

	@Transactional
	public WarrantyResponse createWarranty(WarrantyRequest request) {
		validateWarrantyDates(request.startDate(), request.endDate());
		var initialStatus = request.status() == null || request.status().isBlank()
				? "PENDING"
				: normalizeStatus(request.status(), WARRANTY_STATUSES, "warranty");
		if (!"PENDING".equals(initialStatus)) {
			throw new InvalidRequestException("New warranties must start with PENDING status");
		}
		var warranty = new Warranty();
		applyWarrantyRequest(warranty, request);
		warranty.setStatus(initialStatus);
		if (request.endDate() != null && !request.endDate().isAfter(LocalDateTime.now())) {
			warranty.setStatus("EXPIRED");
		}
		return toWarrantyResponse(warrantyRepository.save(warranty));
	}

	@Transactional
	public WarrantyResponse updateWarranty(Integer warrantyId, WarrantyRequest request) {
		validateWarrantyDates(request.startDate(), request.endDate());
		var warranty = warrantyRepository.findById(warrantyId)
				.orElseThrow(() -> new ResourceNotFoundException("Warranty", warrantyId));
		var currentStatus = normalizeStatus(warranty.getStatus(), WARRANTY_STATUSES, "warranty");
		var targetStatus = request.status() == null || request.status().isBlank()
				? currentStatus
				: normalizeStatus(request.status(), WARRANTY_STATUSES, "warranty");
		if (request.endDate() != null && !request.endDate().isAfter(LocalDateTime.now())
				&& !"VOIDED".equals(targetStatus)) {
			targetStatus = "EXPIRED";
		}
		if (!currentStatus.equals(targetStatus)) {
			validateWarrantyTransition(warranty, targetStatus, request.endDate());
		}
		applyWarrantyRequest(warranty, request);
		warranty.setStatus(targetStatus);
		return toWarrantyResponse(warrantyRepository.save(warranty));
	}

	@Transactional
	public WarrantyResponse updateWarrantyStatus(Integer warrantyId, String status) {
		var targetStatus = normalizeStatus(status, WARRANTY_STATUSES, "warranty");
		expireEndedWarranties();
		var warranty = warrantyRepository.findById(warrantyId)
				.orElseThrow(() -> new ResourceNotFoundException("Warranty", warrantyId));
		var currentStatus = normalizeStatus(warranty.getStatus(), WARRANTY_STATUSES, "warranty");
		if (targetStatus.equals(currentStatus)) {
			return toWarrantyResponse(warranty);
		}
		validateWarrantyTransition(warranty, targetStatus, warranty.getEndDate());
		warranty.setStatus(targetStatus);
		return toWarrantyResponse(warrantyRepository.save(warranty));
	}

	private Customer findCustomer(Integer customerId) {
		return customerRepository.findById(customerId)
				.orElseThrow(() -> new ResourceNotFoundException("Customer", customerId));
	}

	private SalesOrder findOrder(Integer orderId) {
		return orderRepository.findById(orderId)
				.orElseThrow(() -> new ResourceNotFoundException("Order", orderId));
	}

	private void applyCustomerRequest(Customer customer, CustomerRequest request) {
		customer.setFullname(request.fullname().trim());
		customer.setPhone(request.phone().trim());
		customer.setAddress(request.address());
		customer.setEmail(request.email() == null ? null : request.email().trim());
	}

	private void applyWarrantyRequest(Warranty warranty, WarrantyRequest request) {
		var unit = productUnitRepository.findById(request.unitId())
				.orElseThrow(() -> new ResourceNotFoundException("Product unit", request.unitId()));
		warranty.setUnit(unit);
		warranty.setType(request.type());
		warranty.setStartDate(request.startDate());
		warranty.setEndDate(request.endDate());
		warranty.setStatus(request.status() == null || request.status().isBlank()
				? "PENDING"
				: request.status().trim().toUpperCase(Locale.ROOT));
	}

	private boolean isValidOrderTransition(String currentStatus, String targetStatus) {
		return "PENDING".equals(currentStatus)
					&& Set.of("CONFIRMED", "CANCELLED").contains(targetStatus)
				|| "CONFIRMED".equals(currentStatus)
						&& Set.of("PROCESSING", "CANCELLED").contains(targetStatus)
				|| "PROCESSING".equals(currentStatus) && "COMPLETED".equals(targetStatus);
	}

	private void validateWarrantyTransition(
			Warranty warranty, String targetStatus, LocalDateTime endDate) {
		var currentStatus = normalizeStatus(warranty.getStatus(), WARRANTY_STATUSES, "warranty");
		var now = LocalDateTime.now();
		boolean endDatePassed = endDate != null && !endDate.isAfter(now);
		boolean validTransition = "PENDING".equals(currentStatus)
					&& Set.of("ACTIVE", "VOIDED").contains(targetStatus)
				|| "ACTIVE".equals(currentStatus)
						&& Set.of("SUSPENDED", "VOIDED").contains(targetStatus)
				|| "SUSPENDED".equals(currentStatus)
						&& "ACTIVE".equals(targetStatus)
				|| Set.of("PENDING", "ACTIVE", "SUSPENDED").contains(currentStatus)
						&& "EXPIRED".equals(targetStatus) && endDatePassed;
		if ("ACTIVE".equals(targetStatus) && endDatePassed) {
			throw new ResourceConflictException("An ended warranty cannot be activated");
		}
		if (!validTransition) {
			throw new ResourceConflictException(
					"Warranty cannot transition from " + currentStatus + " to " + targetStatus);
		}
	}

	private void expireEndedWarranties() {
		warrantyRepository.expireEndedWarranties(LocalDateTime.now());
	}

	private String normalizeFilter(String value, Set<String> allowedStatuses, String resource) {
		if (value == null || value.isBlank()) {
			return null;
		}
		return normalizeStatus(value, allowedStatuses, resource);
	}

	private String normalizeStatus(String value, Set<String> allowedStatuses, String resource) {
		if (value == null || value.isBlank()) {
			throw new InvalidRequestException("A " + resource + " status is required");
		}
		var normalized = value.trim().toUpperCase(Locale.ROOT);
		if (!allowedStatuses.contains(normalized)) {
			throw new InvalidRequestException("Unsupported " + resource + " status: " + value);
		}
		return normalized;
	}

	private String normalizePaymentStatus(String value) {
		if ("PAID".equalsIgnoreCase(value == null ? null : value.trim())) {
			return "SUCCESS";
		}
		return normalizeStatus(value, PAYMENT_STATUSES, "payment");
	}

	private void validateWarrantyDates(LocalDateTime startDate, LocalDateTime endDate) {
		if (startDate != null && endDate != null && endDate.isBefore(startDate)) {
			throw new InvalidRequestException("Warranty endDate must not be before startDate");
		}
	}

	private String blankToNull(String value) {
		return value == null || value.isBlank() ? null : value.trim();
	}

	private CustomerResponse toCustomerResponse(Customer customer) {
		return new CustomerResponse(customer.getCustomerId(), customer.getUserId(), customer.getFullname(),
				customer.getPhone(), customer.getAddress(), customer.getEmail());
	}

	private OrderResponse toOrderResponse(SalesOrder order) {
		return new OrderResponse(order.getOrderId(), order.getCustomer().getCustomerId(), order.getCreatedBy(),
				order.getTotalAmount(), order.getStatus(), order.getCreatedAt());
	}

	private PaymentResponse toPaymentResponse(Payment payment) {
		return new PaymentResponse(payment.getPaymentId(), payment.getOrder().getOrderId(), payment.getAmount(),
				payment.getMethod(), normalizePaymentStatus(payment.getStatus()), payment.getPaidAt());
	}

	private ProductUnitResponse toProductUnitResponse(ProductUnit productUnit) {
		return new ProductUnitResponse(productUnit.getUnitId(), productUnit.getOrderItem().getOrderItemId(),
				productUnit.getOrderItem().getVariantId(),
				productUnit.getCustomer() == null ? null : productUnit.getCustomer().getCustomerId(),
				productUnit.getSerialNumber(), productUnit.getSoldAt(), productUnit.getStatus());
	}

	private WarrantyResponse toWarrantyResponse(Warranty warranty) {
		return new WarrantyResponse(warranty.getWarrantyId(), warranty.getUnit().getUnitId(), warranty.getType(),
				warranty.getStartDate(), warranty.getEndDate(), warranty.getStatus());
	}
}
