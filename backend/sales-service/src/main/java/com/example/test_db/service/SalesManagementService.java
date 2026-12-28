package com.example.test_db.service;

import com.example.test_db.dto.CheckoutRequest;
import com.example.test_db.dto.CheckoutResponse;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.util.List;
import java.util.LinkedHashMap;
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
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.example.test_db.dto.CustomerRequest;
import com.example.test_db.dto.CustomerResponse;
import com.example.test_db.dto.OrderItemRequest;
import com.example.test_db.dto.OrderItemResponse;
import com.example.test_db.dto.OrderRequest;
import com.example.test_db.dto.OrderResponse;
import com.example.test_db.dto.InventoryOperationResponse;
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
import com.example.test_db.inventory.InventoryOperationOutbox;
import com.example.test_db.inventory.InventoryReservationClient;
import com.example.test_db.repository.CustomerRepository;
import com.example.test_db.repository.OrderItemRepository;
import com.example.test_db.repository.PaymentRepository;
import com.example.test_db.repository.ProductUnitRepository;
import com.example.test_db.repository.SalesOrderRepository;
import com.example.test_db.repository.WarrantyRepository;
import com.example.test_db.security.OwnershipGuard;

@Service
@Transactional(readOnly = true)
public class SalesManagementService {
	private static final Set<String> ORDER_STATUSES =
			Set.of("PENDING", "RESERVING", "CONFIRMED", "PROCESSING",
					"COMMITTING", "COMPLETED", "CANCELLING", "CANCELLED");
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
	private final InventoryOperationOutbox inventoryOperationOutbox;
	private final JdbcTemplate jdbcTemplate;
	private final TransactionTemplate transactionTemplate;
	private final OwnershipGuard ownership;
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
			InventoryOperationOutbox inventoryOperationOutbox,
			JdbcTemplate jdbcTemplate,
			PlatformTransactionManager transactionManager,
			OwnershipGuard ownershipGuard,
			@Value("${payment.mock.webhook-secret:retailcare-local-secret}") String mockWebhookSecret,
			@Value("${payment.mock.enabled:false}") boolean mockWebhookEnabled) {
		this.customerRepository = customerRepository;
		this.orderRepository = orderRepository;
		this.orderItemRepository = orderItemRepository;
		this.paymentRepository = paymentRepository;
		this.productUnitRepository = productUnitRepository;
		this.warrantyRepository = warrantyRepository;
		this.inventoryReservationClient = inventoryReservationClient;
		this.inventoryOperationOutbox = inventoryOperationOutbox;
		this.jdbcTemplate = jdbcTemplate;
		this.transactionTemplate = new TransactionTemplate(transactionManager);
		this.ownership = ownershipGuard;
		this.mockWebhookSecret = mockWebhookSecret;
		this.mockWebhookEnabled = mockWebhookEnabled;
	}

	public List<CustomerResponse> getCustomers(String keyword, int page, int size) {
		var pageable = PageRequest.of(page - 1, size, Sort.by("customerId").ascending());
		var owner = ownership.currentCustomerUserId();
		if (owner != null) {
			// A newly registered user has no profile yet. Never search the shared directory.
			var term = keyword == null ? "" : keyword.strip().toLowerCase(java.util.Locale.ROOT);
			return customerRepository.findByUserId(owner, pageable).stream()
					.map(this::toCustomerResponse)
					.filter(c -> term.isEmpty() || java.util.stream.Stream.of(c.fullname(), c.phone(), c.email())
							.filter(java.util.Objects::nonNull)
							.anyMatch(value -> value.toLowerCase(java.util.Locale.ROOT).contains(term)))
					.toList();
		}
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
		// A newly registered customer has no Sales profile yet. Bind a profile
		// created through the authenticated API to that Identity user so subsequent
		// ownership checks and profile loads can find it.
		var authenticatedCustomerUserId = ownership.currentCustomerUserId();
		if (authenticatedCustomerUserId != null) {
			customer.setUserId(authenticatedCustomerUserId);
		}
		applyCustomerRequest(customer, request);
		return toCustomerResponse(customerRepository.save(customer));
	}

	public CustomerResponse getCustomer(Integer customerId) {
		ownership.requireCustomer(customerId);
		return toCustomerResponse(findCustomer(customerId));
	}

	@Transactional
	public CustomerResponse updateCustomer(Integer customerId, CustomerRequest request) {
		ownership.requireCustomer(customerId);
		var customer = findCustomer(customerId);
		applyCustomerRequest(customer, request);
		return toCustomerResponse(customerRepository.save(customer));
	}

	@Transactional
	public void deleteCustomer(Integer customerId) {
		ownership.requireCustomer(customerId);
		customerRepository.delete(findCustomer(customerId));
	}

	public List<ProductUnitResponse> getCustomerProductUnits(Integer customerId) {
		ownership.requireCustomer(customerId);
		findCustomer(customerId);
		return productUnitRepository.findByCustomerCustomerId(customerId).stream()
				.map(this::toProductUnitResponse)
				.toList();
	}

	public List<OrderResponse> getOrders(Integer customerId, String status, int page, int size) {
		customerId = ownership.scopeCustomer(customerId);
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
		ownership.requireCustomer(request.customerId());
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
		return persistPricedOrder(customer, request.warehouseId(), idempotencyKey, priceItems(groupedItems.values()), "");
	}

	@Transactional(propagation = Propagation.NOT_SUPPORTED)
	public BigDecimal quote(CheckoutRequest request) {
        ownership.checkoutCustomer();
        var items = priceItems(request.items().stream().map(i -> new OrderItemRequest(i.variantId(), i.quantity(), null)).toList());
        var total = items.stream().map(i -> i.unitPrice().multiply(BigDecimal.valueOf(i.quantity()))).reduce(BigDecimal.ZERO, BigDecimal::add);
        return total.subtract(Promotions.discount(jdbcTemplate, Promotions.normalize(request.coupon()), total, false));
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public CheckoutResponse checkout(String key, CheckoutRequest request) {
		var customerId = ownership.checkoutCustomer();
		var quantities = new java.util.TreeMap<Integer, Integer>();
		try {
			for (var item : request.items()) {
				quantities.merge(item.variantId(), item.quantity(), Math::addExact);
			}
		} catch (ArithmeticException exception) {
			throw new InvalidRequestException("Total quantity exceeds the supported range");
		}
		var coupon = Promotions.normalize(request.coupon());
        var fingerprint = request.paymentMethod().name() + ":" + quantities + (coupon.isEmpty() ? "" : ":" + coupon);
		var existing = checkoutOrder(customerId, key, fingerprint);
		if (existing != null) return checkoutStatus(existing);

		var items = priceItems(quantities.entrySet().stream()
				.map(item -> new OrderItemRequest(item.getKey(), item.getValue(), null)).toList());
		var total = items.stream().map(item -> item.unitPrice().multiply(BigDecimal.valueOf(item.quantity())))
				.reduce(BigDecimal.ZERO, BigDecimal::add);
		if (total.signum() <= 0 || total.compareTo(new BigDecimal("9999999999.99")) > 0) {
			throw new InvalidRequestException("Checkout total is outside the supported monetary range");
		}
		var orderId = transactionTemplate.execute(status -> {
			jdbcTemplate.queryForObject("SELECT customer_id FROM customers WHERE customer_id = ? FOR UPDATE",
					Integer.class, customerId);
			var replay = checkoutOrder(customerId, key, fingerprint);
			if (replay != null) return replay;
			var order = persistPricedOrder(findCustomer(customerId), null, null, items, coupon);
            if (request.expectedTotal()!=null && request.expectedTotal().compareTo(order.totalAmount())!=0)
                throw new InvalidRequestException("Total changed. Apply the code again.");
			jdbcTemplate.update("""
					INSERT INTO sales_checkouts (customer_id, checkout_key, request_fingerprint, order_id, payment_method)
					VALUES (?, ?, ?, ?, ?)
					""", customerId, key, fingerprint, order.orderId(), request.paymentMethod().name());
			updateOrderStatusInTransaction(order.orderId(), "CONFIRMED");
			return order.orderId();
		});
		return checkoutStatus(orderId);
	}

	private Integer checkoutOrder(Integer customerId, String key, String fingerprint) {
		return jdbcTemplate.query("""
				SELECT order_id, request_fingerprint FROM sales_checkouts WHERE customer_id = ? AND checkout_key = ?
				""", (rs, rowNum) -> {
			if (!fingerprint.equals(rs.getString("request_fingerprint"))) {
				throw new ResourceConflictException("Checkout key was already used with a different request");
			}
			return rs.getInt("order_id");
		}, customerId, key).stream().findFirst().orElse(null);
	}

	public CheckoutResponse checkoutStatus(Integer orderId) {
		var customerId = ownership.checkoutCustomer();
		ownership.requireOrder(orderId);
		return jdbcTemplate.query("""
				SELECT o.status, o.total_amount, p.payment_id, p.status AS payment_status,
				  CASE WHEN c.reconciliation_required THEN 'RECONCILIATION_REQUIRED'
				       WHEN o.status IN ('CANCELLING', 'CANCELLED') THEN o.status
				       WHEN EXISTS (SELECT 1 FROM inventory_operations io
				                    WHERE io.order_id = o.order_id AND io.status = 'FAILED'
				                    AND io.operation_type IN ('ORDER_RESERVE', 'PAYMENT_COMMIT', 'ORDER_RELEASE', 'CHECKOUT_RESTOCK'))
				       THEN 'INVENTORY_FAILED'
				       WHEN o.status IN ('RESERVING', 'COMMITTING') THEN 'RESERVING'
				       WHEN p.status = 'SUCCESS' AND EXISTS (SELECT 1 FROM inventory_operations io
				                    WHERE io.order_id = o.order_id AND io.operation_type = 'PAYMENT_COMMIT'
				                    AND io.status <> 'SUCCEEDED') THEN 'FINALIZING'
				       ELSE o.status END AS checkout_status
				FROM sales_checkouts c JOIN orders o ON o.order_id = c.order_id
				LEFT JOIN payments p ON p.order_id = o.order_id AND p.idempotency_key = CONCAT('checkout:', o.order_id)
				WHERE c.order_id = ? AND c.customer_id = ?
				""", (rs, rowNum) -> new CheckoutResponse(orderId, rs.getString("status"),
				rs.getString("checkout_status"), rs.getBigDecimal("total_amount"),
				rs.getObject("payment_id", Integer.class), rs.getString("payment_status")),
				orderId, customerId).stream().findFirst()
				.orElseThrow(() -> new ResourceNotFoundException("Checkout", orderId));
	}

	@Transactional
	public CheckoutResponse cancelCheckout(Integer orderId) {
		checkoutStatus(orderId);
		lockOrder(orderId);
		var checkout = checkoutStatus(orderId);
		if (Set.of("CANCELLING", "CANCELLED").contains(checkout.orderStatus())) return checkout;
		if (!Set.of("PENDING", "CONFIRMED").contains(checkout.orderStatus())
				|| (checkout.paymentStatus() != null
				&& !Set.of("PENDING", "FAILED", "CANCELLED").contains(checkout.paymentStatus()))) {
			throw new ResourceConflictException("Checkout cannot be cancelled in its current state");
		}
		jdbcTemplate.update("UPDATE payments SET status = 'CANCELLED', updated_at = CURRENT_TIMESTAMP "
				+ "WHERE order_id = ? AND status = 'PENDING'", orderId);
		if (checkoutInventoryCommitted(orderId)) {
			restockCheckout(orderId);
		} else {
			updateOrderStatusInTransaction(orderId, "CANCELLED");
			orderRepository.flush();
		}
		return checkoutStatus(orderId);
	}

	private void restockCheckout(Integer orderId) {
		var order = findOrder(orderId);
		inventoryOperationOutbox.enqueueCheckoutRestock(orderId, order.getWarehouseId(),
				jdbcTemplate.query("SELECT variant_id, quantity, unit_price FROM order_items WHERE order_id = ?",
						(rs, row) -> new OrderItemRequest(rs.getInt(1), rs.getInt(2), rs.getBigDecimal(3)), orderId));
		recordOrderStatus(orderId, order.getStatus(), "CANCELLING", "Checkout stock compensation requested");
		order.setStatus("CANCELLING");
		orderRepository.saveAndFlush(order);
	}

	private boolean checkoutInventoryCommitted(Integer orderId) {
		return Boolean.TRUE.equals(jdbcTemplate.queryForObject("""
				SELECT EXISTS (SELECT 1 FROM inventory_operations
				WHERE order_id = ? AND operation_type = 'PAYMENT_COMMIT' AND status = 'SUCCEEDED')
				""", Boolean.class, orderId));
	}

	private boolean isCheckoutOrder(Integer orderId) {
		return Boolean.TRUE.equals(jdbcTemplate.queryForObject(
				"SELECT EXISTS (SELECT 1 FROM sales_checkouts WHERE order_id = ?)", Boolean.class, orderId));
	}

	@org.springframework.scheduling.annotation.Scheduled(fixedDelayString = "${checkout.expiration-check-ms:30000}")
	@Transactional(propagation = Propagation.NOT_SUPPORTED)
	public void expirePendingCheckouts() {
		var orderIds = jdbcTemplate.query("""
				SELECT c.order_id FROM sales_checkouts c JOIN orders o ON o.order_id = c.order_id
				JOIN payments p ON p.order_id = o.order_id
				WHERE c.payment_method <> 'COD' AND c.reservation_expires_at <= CURRENT_TIMESTAMP
				AND o.status = 'CONFIRMED' AND p.status = 'PENDING'
				ORDER BY c.reservation_expires_at LIMIT 50
				""", (rs, row) -> rs.getInt(1));
		for (int orderId : orderIds) {
			transactionTemplate.executeWithoutResult(status -> {
				lockOrder(orderId);
				if (!"CONFIRMED".equals(findOrder(orderId).getStatus())) return;
				int expired = jdbcTemplate.update("""
						UPDATE payments SET status = 'CANCELLED', updated_at = CURRENT_TIMESTAMP
						WHERE order_id = ? AND status = 'PENDING'
						""", orderId);
				if (expired > 0) updateOrderStatusInTransaction(orderId, "CANCELLED");
			});
		}
	}

	private List<OrderItemRequest> priceItems(java.util.Collection<OrderItemRequest> items) {
		return items.stream().map(item -> {
			var price = inventoryReservationClient.currentPrice(item.variantId());
			if (price == null || price.signum() < 0) {
				throw new ResourceConflictException("Invalid catalog price for variant " + item.variantId());
			}
			return new OrderItemRequest(item.variantId(), item.quantity(), price);
		}).toList();
	}

	private OrderResponse persistPricedOrder(Customer customer, Integer warehouseId, String idempotencyKey,
			List<OrderItemRequest> items, String coupon) {
		var order = new SalesOrder();
		order.setCustomer(customer);
		order.setWarehouseId(warehouseId == null ? 1 : warehouseId);
		order.setCreatedAt(LocalDateTime.now());
		order.setStatus("PENDING");
		order.setTotalAmount(BigDecimal.ZERO);
		order.setIdempotencyKey(idempotencyKey);
		order = orderRepository.save(order);

		var total = BigDecimal.ZERO;
		for (OrderItemRequest itemRequest : items) {
				var price = itemRequest.unitPrice();
				var item = new OrderItem();
				item.setOrder(order);
				item.setVariantId(itemRequest.variantId());
				item.setQuantity(itemRequest.quantity());
				item.setUnitPrice(price);
				var subtotal = price
						.multiply(BigDecimal.valueOf(itemRequest.quantity()));
				item.setSubtotal(subtotal);
				orderItemRepository.save(item);
				total = total.add(subtotal);
		}

		if (!coupon.isEmpty()) {
            var discount = Promotions.discount(jdbcTemplate, coupon, total, true);
            jdbcTemplate.update("INSERT INTO coupon_uses(order_id,code,discount) VALUES(?,?,?)", order.getOrderId(), coupon, discount);
            total = total.subtract(discount);
        }
        order.setTotalAmount(total);
		return toOrderResponse(orderRepository.save(order));
	}

	public OrderResponse getOrder(Integer orderId) {
		ownership.requireOrder(orderId);
		return toOrderResponse(findOrder(orderId));
	}

	public List<OrderItemResponse> getOrderItems(Integer orderId) {
		ownership.requireOrder(orderId);
		findOrder(orderId);
		return orderItemRepository.findByOrderOrderId(orderId).stream()
				.map(item -> new OrderItemResponse(item.getOrderItemId(), orderId, item.getVariantId(),
						item.getQuantity(), item.getUnitPrice(), item.getSubtotal())).toList();
	}

	public List<OrderStatusHistoryResponse> getOrderStatusHistory(Integer orderId) {
		ownership.requireOrder(orderId);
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

	@Transactional(propagation = Propagation.NOT_SUPPORTED)
	public OrderResponse updateOrderStatus(Integer orderId, String status) {
        return updateOrderStatus(orderId, status, null);
    }

    public OrderResponse updateOrderStatus(Integer orderId, String status, String reason) {
		ownership.requireStaff();
		var result = transactionTemplate.execute(transactionStatus -> {
			if ("CANCELLED".equalsIgnoreCase(status.trim()) && isCheckoutOrder(orderId)) {
				throw new ResourceConflictException("Checkout cancellation must use the dedicated operation");
			}
			var update = updateOrderStatusInTransaction(orderId, status);
            if ("CANCELLED".equalsIgnoreCase(status.trim()) && reason != null && !reason.isBlank())
                recordOrderStatus(orderId, "CANCELLING", "CANCELLING", "Rejected: " + reason.trim());
            return update;
		});
		if (result.operationId() != null && !inventoryOperationOutbox.dispatchNow(result.operationId())) {
			throw new ResourceConflictException(
					"Inventory operation did not complete; inspect order inventory operations for its status");
		}
		return getOrder(orderId);
	}

	private OrderStatusUpdateResult updateOrderStatusInTransaction(Integer orderId, String status) {
		lockOrder(orderId);
		var order = findOrder(orderId);
		var targetStatus = normalizeStatus(status, ORDER_STATUSES, "order");
		if (Set.of("RESERVING", "COMMITTING", "CANCELLING").contains(targetStatus)) {
			throw new InvalidRequestException("Order status is managed by the inventory workflow");
		}
		var currentStatus = normalizeStatus(order.getStatus(), ORDER_STATUSES, "order");
		if (currentStatus.equals(targetStatus)) {
			return new OrderStatusUpdateResult(null);
		}
		if (isCheckoutOrder(orderId) && "PROCESSING".equals(targetStatus)
				&& !checkoutInventoryCommitted(orderId)) {
			throw new ResourceConflictException("Checkout inventory must be committed before fulfillment");
		}
		var pendingOperation = pendingOperation(currentStatus, targetStatus);
		if (pendingOperation != null) {
			return new OrderStatusUpdateResult(inventoryOperationOutbox.enqueue(
					orderId, pendingOperation, operationTargetStatus(pendingOperation)));
		}
		if (!isValidOrderTransition(currentStatus, targetStatus)) {
			throw new ResourceConflictException(
					"Order cannot transition from " + currentStatus + " to " + targetStatus);
		}
		if ("CONFIRMED".equals(targetStatus)) {
			var operationId = inventoryOperationOutbox.enqueue(orderId, "ORDER_RESERVE", "CONFIRMED");
			order.setStatus("RESERVING");
			recordOrderStatus(orderId, currentStatus, "RESERVING", "Inventory reservation requested");
			orderRepository.save(order);
			return new OrderStatusUpdateResult(operationId);
		}
		if ("CANCELLED".equals(targetStatus)
				&& paymentRepository.existsByOrderOrderIdAndStatusIn(
						orderId, List.of("PENDING", "SUCCESS", "PAID"))) {
			throw new ResourceConflictException(
					"Cancel or refund outstanding payments before cancelling the order");
		}
		if ("CANCELLED".equals(targetStatus)) {
			var operationId = inventoryOperationOutbox.enqueue(orderId, "ORDER_RELEASE", "CANCELLED");
			order.setStatus("CANCELLING");
			recordOrderStatus(orderId, currentStatus, "CANCELLING", "Inventory release requested");
			orderRepository.save(order);
			return new OrderStatusUpdateResult(operationId);
		}
		if ("COMPLETED".equals(targetStatus)
				&& !paymentRepository.existsByOrderOrderIdAndStatusIn(orderId, List.of("SUCCESS", "PAID", "REFUNDED"))) {
			throw new ResourceConflictException("Order can only be completed after successful payment");
		}
		if ("COMPLETED".equals(targetStatus)) {
			if (isCheckoutOrder(orderId)) {
				order.setStatus(targetStatus);
				recordOrderStatus(orderId, currentStatus, targetStatus, null);
				orderRepository.save(order);
				return new OrderStatusUpdateResult(null);
			}
			var operationId = inventoryOperationOutbox.enqueue(orderId, "ORDER_COMMIT", "COMPLETED");
			order.setStatus("COMMITTING");
			recordOrderStatus(orderId, currentStatus, "COMMITTING", "Inventory commit requested");
			orderRepository.save(order);
			return new OrderStatusUpdateResult(operationId);
		}
		order.setStatus(targetStatus);
		recordOrderStatus(orderId, currentStatus, targetStatus, null);
		orderRepository.save(order);
		return new OrderStatusUpdateResult(null);
	}

	public List<InventoryOperationResponse> getInventoryOperations(Integer orderId) {
		ownership.requireOrder(orderId);
		findOrder(orderId);
		return inventoryOperationOutbox.getOperations(orderId);
	}

	public List<PaymentResponse> getOrderPayments(Integer orderId) {
		ownership.requireOrder(orderId);
		findOrder(orderId);
		return paymentRepository.findByOrderOrderIdOrderByPaidAtDesc(orderId).stream()
				.map(this::toPaymentResponse)
				.toList();
	}

	@Transactional(readOnly = true)
	public List<PaymentResponse> getPayments(int page, int size) {
		ownership.requireAuthenticatedStaff();
		var pageable = PageRequest.of(page - 1, size, Sort.by("paymentId").descending());
		return paymentRepository.findAll(pageable).map(this::toPaymentResponse).getContent();
	}

	public PaymentResponse getPayment(Integer paymentId) {
		ownership.requirePayment(paymentId);
		var payment = paymentRepository.findById(paymentId)
				.orElseThrow(() -> new ResourceNotFoundException("Payment", paymentId));
		return toPaymentResponse(payment);
	}

	@Transactional(propagation = Propagation.NOT_SUPPORTED)
	public PaymentResponse updatePaymentStatus(Integer paymentId, PaymentStatusRequest request) {
		ownership.requireStaff();
		var result = transactionTemplate.execute(status -> applyPaymentStatus(paymentId, request, false));
		dispatchPaymentOperation(result.operationId());
		return result.payment();
	}

	private PaymentStatusResult applyPaymentStatus(Integer paymentId, PaymentStatusRequest request, boolean providerConfirmed) {
		var orderId = lockPaymentOrder(paymentId);
		var payment = paymentRepository.findById(paymentId)
				.orElseThrow(() -> new ResourceNotFoundException("Payment", paymentId));
		var currentStatus = normalizePaymentStatus(payment.getStatus());
		var targetStatus = normalizeStatus(request.status(), PAYMENT_STATUSES, "payment");
		if (providerConfirmed && isCheckoutOrder(orderId)
				&& payment.getAmount().compareTo(payment.getOrder().getTotalAmount()) != 0) {
			throw new ResourceConflictException("Payment amount does not match the stored order total");
		}
		if (providerConfirmed && "COD".equals(payment.getMethod()) && isCheckoutOrder(orderId)) {
			throw new ResourceConflictException("Checkout COD is collected by authorized staff, not the mock webhook");
		}
		if (currentStatus.equals(targetStatus)) {
			return new PaymentStatusResult(
					toPaymentResponse(payment),
					findPaymentOperation(orderId, targetStatus));
		}
		if (providerConfirmed && "SUCCESS".equals(targetStatus) && isCheckoutOrder(orderId)
				&& !"COD".equals(payment.getMethod())
				&& (Set.of("FAILED", "CANCELLED").contains(currentStatus)
					|| Boolean.TRUE.equals(jdbcTemplate.queryForObject("""
						SELECT EXISTS (SELECT 1 FROM sales_checkouts
						WHERE order_id = ? AND reservation_expires_at <= CURRENT_TIMESTAMP)
						""", Boolean.class, orderId)))) {
			payment.setStatus("SUCCESS");
			payment.setPaidAt(LocalDateTime.now());
			payment.setProviderTransactionId("MOCK-" + paymentId);
			payment.setUpdatedAt(LocalDateTime.now());
			jdbcTemplate.update("UPDATE sales_checkouts SET reconciliation_required = TRUE WHERE order_id = ?", orderId);
			return new PaymentStatusResult(toPaymentResponse(paymentRepository.save(payment)), null);
		}
		boolean collectingCod = "SUCCESS".equals(targetStatus) && !providerConfirmed
				&& "COD".equals(payment.getMethod()) && isCheckoutOrder(orderId);
		if (collectingCod) {
			ownership.requireAuthenticatedStaff();
			if (!"PROCESSING".equals(payment.getOrder().getStatus()) || !checkoutInventoryCommitted(orderId)) {
				throw new ResourceConflictException("COD collection requires a processing order with committed stock");
			}
		}
		if ("SUCCESS".equals(targetStatus) && !providerConfirmed && !collectingCod) {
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
		Long operationId = null;
		payment.setStatus(targetStatus);
		if ("SUCCESS".equals(targetStatus)) {
			payment.setPaidAt(LocalDateTime.now());
			payment.setProvider(collectingCod ? "CASH" : "MOCK");
			if (!collectingCod) {
				payment.setProviderTransactionId("MOCK-" + payment.getPaymentId());
				operationId = inventoryOperationOutbox.enqueue(orderId, "PAYMENT_COMMIT", null);
			}
		}
		if (Set.of("FAILED", "CANCELLED").contains(targetStatus)) {
			if (!isCheckoutOrder(orderId)) {
				operationId = inventoryOperationOutbox.enqueue(orderId, "PAYMENT_RELEASE", null);
			} else if (!checkoutInventoryCommitted(orderId)) {
				var order = payment.getOrder();
				recordOrderStatus(orderId, order.getStatus(), "CANCELLING", "Checkout payment did not complete");
				order.setStatus("CANCELLING");
				operationId = inventoryOperationOutbox.enqueue(orderId, "PAYMENT_RELEASE", "CANCELLED");
			} else if ("COD".equals(payment.getMethod())
					&& Set.of("CONFIRMED", "PROCESSING").contains(payment.getOrder().getStatus())) {
				ownership.requireAuthenticatedStaff();
				restockCheckout(orderId);
			} else {
				throw new ResourceConflictException("Committed checkout cannot be cancelled in its current state");
			}
		}
		if (Set.of("FAILED", "CANCELLED").contains(targetStatus) && request.reason() != null && !request.reason().isBlank()) {
            var state = payment.getOrder().getStatus();
            recordOrderStatus(orderId, state, state, "Rejected: " + request.reason().trim());
        }
        payment.setUpdatedAt(LocalDateTime.now());
		return new PaymentStatusResult(toPaymentResponse(paymentRepository.save(payment)), operationId);
	}

	@Transactional(propagation = Propagation.NOT_SUPPORTED)
	public PaymentResponse processMockWebhook(MockPaymentWebhookRequest request) {
		if (!mockWebhookEnabled) {
			throw new InvalidRequestException("Mock payment webhook is disabled");
		}
		if (request.eventId().length() > 150) {
			throw new InvalidRequestException("Webhook eventId must not exceed 150 characters");
		}
		var payload = request.eventId() + ":" + request.paymentId() + ":"
				+ request.status().trim().toUpperCase(Locale.ROOT);
		if (!MessageDigest.isEqual(sign(payload).getBytes(StandardCharsets.UTF_8),
				request.signature().trim().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8))) {
			throw new InvalidRequestException("Invalid mock payment webhook signature");
		}
		var result = transactionTemplate.execute(status -> {
			var normalizedStatus = normalizeStatus(request.status(), PAYMENT_STATUSES, "payment");
			lockPaymentOrder(request.paymentId());
			var events = jdbcTemplate.query(
					"SELECT payment_id, event_status FROM payment_webhook_events WHERE event_id = ?",
					(rs, rowNum) -> new WebhookEvent(rs.getInt("payment_id"), rs.getString("event_status")),
					request.eventId());
			if (!events.isEmpty()) {
				var event = events.get(0);
				if (!event.paymentId().equals(request.paymentId()) || !event.status().equals(normalizedStatus)) {
					throw new ResourceConflictException("Webhook eventId was already used for a different payment update");
				}
				var payment = paymentRepository.findById(request.paymentId())
						.orElseThrow(() -> new ResourceNotFoundException("Payment", request.paymentId()));
				return new PaymentStatusResult(
						toPaymentResponse(payment),
						findPaymentOperation(payment.getOrder().getOrderId(), normalizedStatus));
			}
			jdbcTemplate.update(
					"INSERT INTO payment_webhook_events (event_id, payment_id, event_status) VALUES (?, ?, ?)",
					request.eventId(), request.paymentId(), normalizedStatus);
			return applyPaymentStatus(
					request.paymentId(), new PaymentStatusRequest(request.status(), false), true);
		});
		dispatchPaymentOperation(result.operationId());
		return result.payment();
	}

	private void dispatchPaymentOperation(Long operationId) {
		if (operationId != null) {
			inventoryOperationOutbox.dispatchNow(operationId);
		}
	}

	private Long findPaymentOperation(Integer orderId, String paymentStatus) {
		var operationType = "SUCCESS".equals(paymentStatus)
				? "PAYMENT_COMMIT"
				: Set.of("FAILED", "CANCELLED").contains(paymentStatus) ? "PAYMENT_RELEASE" : null;
		if (operationType == null) {
			return null;
		}
		var operationIds = jdbcTemplate.query(
				"SELECT operation_id FROM inventory_operations WHERE order_id = ? AND operation_type = ?",
				(rs, rowNum) -> rs.getLong(1),
				orderId, operationType);
		return operationIds.isEmpty() ? null : operationIds.get(0);
	}

	private void lockOrder(Integer orderId) {
		try {
			jdbcTemplate.queryForObject(
					"SELECT order_id FROM orders WHERE order_id = ? FOR UPDATE", Integer.class, orderId);
		} catch (EmptyResultDataAccessException exception) {
			throw new ResourceNotFoundException("Order", orderId);
		}
	}

	private Integer lockPaymentOrder(Integer paymentId) {
		Integer orderId;
		try {
			orderId = jdbcTemplate.queryForObject(
					"SELECT order_id FROM payments WHERE payment_id = ?", Integer.class, paymentId);
		} catch (EmptyResultDataAccessException exception) {
			throw new ResourceNotFoundException("Payment", paymentId);
		}
		lockOrder(orderId);
		return orderId;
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
		ownership.requireOrder(request.orderId());
		lockOrder(request.orderId());
		if (isCheckoutOrder(request.orderId())) {
			throw new ResourceConflictException("Payment is initialized by the checkout workflow");
		}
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
		ownership.requirePayment(request.paymentId());
		var payment = paymentRepository.findById(request.paymentId())
				.orElseThrow(() -> new ResourceNotFoundException("Payment", request.paymentId()));
		var type = normalizeStatus(request.type(), Set.of("RETURN", "REFUND", "DISPUTE"), "payment case");
		if (request.amount().compareTo(payment.getAmount()) > 0) {
			throw new InvalidRequestException("Case amount cannot exceed payment amount");
		}
		KeyHolder keyHolder = new GeneratedKeyHolder();
		jdbcTemplate.update(connection -> {
			var statement = connection.prepareStatement(
					"INSERT INTO payment_cases (order_id, payment_id, type, status, amount, reason) " +
							"VALUES (?, ?, ?, 'REQUESTED', ?, ?)",
					new String[] { "case_id" });
			statement.setInt(1, payment.getOrder().getOrderId());
			statement.setInt(2, payment.getPaymentId());
			statement.setString(3, type);
			statement.setBigDecimal(4, request.amount());
			statement.setString(5, request.reason().trim());
			return statement;
		}, keyHolder);
		var caseId = keyHolder.getKey().intValue();
        if ("RETURN".equals(type)) {
            if (request.orderItemId()==null || request.quantity()==null || request.quantity()<1)
                throw new InvalidRequestException("Select an order item and return quantity");
            jdbcTemplate.queryForObject("SELECT payment_id FROM payments WHERE payment_id=? FOR UPDATE",Integer.class,request.paymentId());
            if (jdbcTemplate.queryForObject("SELECT COUNT(*) FROM payment_cases p JOIN inventory_operations o ON o.case_id=p.case_id WHERE p.order_id=? AND p.type='REFUND'",Integer.class,payment.getOrder().getOrderId())>0)
                throw new ResourceConflictException("Refund already includes stock reversal");
            var rows = jdbcTemplate.queryForList("SELECT quantity FROM order_items WHERE order_item_id=? AND order_id=? FOR UPDATE",
                    Integer.class, request.orderItemId(), payment.getOrder().getOrderId());
            int used = jdbcTemplate.queryForObject("SELECT COALESCE(SUM(l.quantity),0) FROM return_lines l JOIN payment_cases p ON p.case_id=l.case_id WHERE l.order_item_id=? AND p.status<>'REJECTED'",Integer.class,request.orderItemId());
            if (rows.isEmpty() || request.quantity()>rows.get(0)-used)
                throw new InvalidRequestException("Invalid item or excess return quantity");
            jdbcTemplate.update("INSERT INTO return_lines VALUES (?,?,?,'REQUESTED')",caseId,request.orderItemId(),request.quantity());
        }
		return getPaymentCase(caseId);
	}

	@Transactional
	public PaymentCaseResponse approvePaymentCase(Integer caseId, boolean approved, String decisionReason) {
		ownership.requireStaff();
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
			jdbcTemplate.queryForObject(
					"SELECT payment_id FROM payments WHERE payment_id = ? FOR UPDATE",
					Integer.class, current.paymentId());
			var refundedAmount = jdbcTemplate.queryForObject(
					"SELECT COALESCE(SUM(amount), 0) FROM payment_cases WHERE payment_id = ? AND type = 'REFUND' AND status = 'APPROVED' AND case_id <> ?",
					BigDecimal.class, current.paymentId(), caseId);
			var payment = paymentRepository.findById(current.paymentId()).orElseThrow();
			if (refundedAmount.add(current.amount()).compareTo(payment.getAmount()) > 0) {
				throw new InvalidRequestException("Approved refunds cannot exceed the paid amount");
			}
		}
		if (approved && "RETURN".equals(current.type())) {
            var lines = jdbcTemplate.queryForList("SELECT l.disposition,l.quantity,i.variant_id FROM return_lines l JOIN order_items i ON i.order_item_id=l.order_item_id WHERE l.case_id=?", caseId);
            if (lines.isEmpty() || !Set.of("RESTOCK","HOLD","EXCHANGE").contains(lines.get(0).get("disposition")))
                throw new ResourceConflictException("Receive and inspect this return first");
            var line=lines.get(0);
            if ("RESTOCK".equals(line.get("disposition"))) {
                var order=findOrder(current.orderId());
                inventoryOperationOutbox.enqueueCaseRestock(caseId,current.orderId(),order.getWarehouseId(),
                    java.util.List.of(new OrderItemRequest(((Number)line.get("variant_id")).intValue(),((Number)line.get("quantity")).intValue(),null)),false);
            }
        }
        var status = approved ? "APPROVED" : "REJECTED";
		jdbcTemplate.update("UPDATE payment_cases SET status = ?, approved_at = CURRENT_TIMESTAMP, decision_reason = ? WHERE case_id = ?",
				status, blankToNull(decisionReason), caseId);
		if (approved && "REFUND".equals(current.type()) && current.paymentId() != null) {
			var payment = paymentRepository.findById(current.paymentId()).orElseThrow();
			boolean releaseBeforeRestock = false;
			if ("REFUND".equals(current.type()) && "SUCCESS".equals(normalizePaymentStatus(payment.getStatus()))) {
				payment.setStatus("REFUNDED");
				payment.setUpdatedAt(LocalDateTime.now());
				paymentRepository.save(payment);
				releaseBeforeRestock = true;
			}
			if ("SUCCESS".equals(normalizePaymentStatus(payment.getStatus()))
					|| "REFUNDED".equals(normalizePaymentStatus(payment.getStatus()))) {
				jdbcTemplate.queryForObject(
						"SELECT payment_id FROM payments WHERE payment_id = ? FOR UPDATE",
						Integer.class, payment.getPaymentId());
				var restockAlreadyRecorded = jdbcTemplate.queryForObject(
						"SELECT COUNT(*) FROM payment_cases prior WHERE prior.payment_id = ? AND prior.case_id <> ? " +
								"AND prior.type IN ('RETURN', 'REFUND') AND prior.status = 'APPROVED' " +
								"AND (prior.restocked_at IS NOT NULL OR EXISTS " +
								"(SELECT 1 FROM inventory_operations io WHERE io.case_id = prior.case_id))",
						Integer.class, payment.getPaymentId(), caseId) > 0;
				if (!restockAlreadyRecorded && jdbcTemplate.queryForObject("SELECT count(*) FROM payment_cases WHERE order_id=? AND type='RETURN' AND status<>'REJECTED'",Integer.class,current.orderId())==0) {
					var quantitiesByVariant = new LinkedHashMap<Integer, Integer>();
					for (var item : orderItemRepository.findByOrderOrderId(payment.getOrder().getOrderId())) {
						quantitiesByVariant.merge(item.getVariantId(), item.getQuantity(), Math::addExact);
					}
					inventoryOperationOutbox.enqueueCaseRestock(
							caseId,
							payment.getOrder().getOrderId(),
							payment.getOrder().getWarehouseId(),
							quantitiesByVariant.entrySet().stream()
								.map(item -> new OrderItemRequest(item.getKey(), item.getValue(), null))
								.toList(),
							releaseBeforeRestock);
				}
			}
		}
		return getPaymentCase(caseId);
	}

	public List<InventoryOperationResponse> getPaymentCaseInventoryOperations(Integer caseId) {
		ownership.requireStaff();
		getPaymentCase(caseId);
		return inventoryOperationOutbox.getOperationsForCase(caseId);
	}

	@Transactional(propagation = Propagation.NOT_SUPPORTED)
	public List<InventoryOperationResponse> retryPaymentCaseInventoryOperations(Integer caseId) {
		ownership.requireStaff();
		var paymentCase = getPaymentCase(caseId);
		if (!"APPROVED".equals(paymentCase.status())) {
			throw new ResourceConflictException("Only approved payment cases can retry Inventory restocking");
		}
		try {
			return inventoryOperationOutbox.retryCaseOperations(caseId);
		} catch (IllegalStateException exception) {
			throw new ResourceConflictException(exception.getMessage());
		}
	}

	public PaymentCaseResponse getPaymentCase(Integer caseId) {
		ownership.requireCase(caseId);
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
		ownership.requireOrder(orderId);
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
		ownership.requireStaff();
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

	private String pendingOperation(String currentStatus, String targetStatus) {
		if ("RESERVING".equals(currentStatus) && "CONFIRMED".equals(targetStatus)) {
			return "ORDER_RESERVE";
		}
		if ("COMMITTING".equals(currentStatus) && "COMPLETED".equals(targetStatus)) {
			return "ORDER_COMMIT";
		}
		if ("CANCELLING".equals(currentStatus) && "CANCELLED".equals(targetStatus)) {
			return "ORDER_RELEASE";
		}
		return null;
	}

	private String operationTargetStatus(String operationType) {
		return switch (operationType) {
			case "ORDER_RESERVE" -> "CONFIRMED";
			case "ORDER_COMMIT" -> "COMPLETED";
			case "ORDER_RELEASE" -> "CANCELLED";
			default -> null;
		};
	}

	public List<ProductUnitResponse> getProductUnits(
			Integer customerId, String status, int page, int size) {
		customerId = ownership.scopeCustomer(customerId);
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
		ownership.requireStaff();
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
		ownership.requireStaff();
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
		ownership.requireProductUnitBySerial(serialNumber.trim());
		var normalizedSerialNumber = serialNumber.trim();
		return productUnitRepository.findBySerialNumber(normalizedSerialNumber)
				.map(this::toProductUnitResponse)
				.orElseThrow(() -> new ResourceNotFoundException("Product unit", normalizedSerialNumber));
	}

	public ProductUnitResponse getProductUnitById(Integer unitId) {
		ownership.requireProductUnit(unitId);
		return productUnitRepository.findById(unitId)
				.map(this::toProductUnitResponse)
				.orElseThrow(() -> new ResourceNotFoundException("Product unit", unitId));
	}

	public OrderItemResponse getOrderItem(Integer orderItemId) {
		ownership.requireOrderItem(orderItemId);
		var item = orderItemRepository.findDetailedById(orderItemId)
				.orElseThrow(() -> new ResourceNotFoundException("Order item", orderItemId));
		return new OrderItemResponse(item.getOrderItemId(), item.getOrder().getOrderId(),
				item.getVariantId(), item.getQuantity(), item.getUnitPrice(), item.getSubtotal());
	}

	@Transactional
	public List<WarrantyResponse> getWarranties(
			Integer unitId, Integer customerId, String status, int page, int size) {
		customerId = ownership.scopeCustomer(customerId);
		if (unitId != null) ownership.requireProductUnit(unitId);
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
		ownership.requireWarranty(warrantyId);
		expireEndedWarranties();
		var warranty = warrantyRepository.findById(warrantyId)
				.orElseThrow(() -> new ResourceNotFoundException("Warranty", warrantyId));
		return toWarrantyResponse(warranty);
	}

	@Transactional
	public WarrantyResponse getWarrantyBySerialNumber(String serialNumber) {
		ownership.requireWarrantyBySerial(serialNumber.trim());
		expireEndedWarranties();
		var normalizedSerialNumber = serialNumber.trim();
		return warrantyRepository.findFirstByUnitSerialNumberOrderByStartDateDesc(normalizedSerialNumber)
				.map(this::toWarrantyResponse)
				.orElseThrow(() -> new ResourceNotFoundException("Warranty", normalizedSerialNumber));
	}

	@Transactional
	public WarrantyResponse createWarranty(WarrantyRequest request) {
		ownership.requireStaff();
		ownership.requireProductUnit(request.unitId());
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
		ownership.requireStaff();
		ownership.requireWarranty(warrantyId);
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
		ownership.requireStaff();
		ownership.requireWarranty(warrantyId);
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

	private record OrderStatusUpdateResult(Long operationId) {
	}

	private record PaymentStatusResult(PaymentResponse payment, Long operationId) {
	}

	private record WebhookEvent(Integer paymentId, String status) {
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
    public java.util.Map<String,Object> activity(int caseId) {
        ownership.authenticatedUser();
        getPaymentCase(caseId);
        return java.util.Map.of("notes",jdbcTemplate.queryForList("SELECT author_id,action,body,created_at FROM case_notes WHERE case_id=? ORDER BY id",caseId),
            "lines",jdbcTemplate.queryForList("SELECT order_item_id,quantity,disposition FROM return_lines WHERE case_id=?",caseId));
    }

    @org.springframework.transaction.annotation.Transactional
    public java.util.Map<String,Object> addCaseNote(int caseId,String action,String body) {
        int user=ownership.authenticatedUser();
        ownership.requireCase(caseId);
        if (!"REQUESTED".equals(jdbcTemplate.queryForObject("SELECT status FROM payment_cases WHERE case_id=? FOR UPDATE",String.class,caseId)))
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT,"Case closed");

        if (!java.util.Set.of("MESSAGE","EVIDENCE").contains(action)) {
            ownership.requireAuthenticatedStaff();
            if (!java.util.Set.of("RECEIVED","RESTOCK","HOLD","EXCHANGE").contains(action)
                    || jdbcTemplate.update("UPDATE return_lines SET disposition=? WHERE case_id=? AND disposition=?",action,caseId,
                       action.equals("RECEIVED")?"REQUESTED":"RECEIVED")!=1)
                throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT,"Invalid inspection step");
        }
        jdbcTemplate.update("INSERT INTO case_notes(case_id,author_id,action,body) VALUES(?,?,?,?)",caseId,user,action,body.trim());
        return activity(caseId);
    }

}
