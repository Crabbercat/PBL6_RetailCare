package com.example.test_db.service;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.example.test_db.dto.CustomerRequest;
import com.example.test_db.dto.CustomerResponse;
import com.example.test_db.dto.OrderItemRequest;
import com.example.test_db.dto.OrderItemResponse;
import com.example.test_db.dto.OrderRequest;
import com.example.test_db.dto.OrderResponse;
import com.example.test_db.dto.PaymentRequest;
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

	public SalesManagementService(
			CustomerRepository customerRepository,
			SalesOrderRepository orderRepository,
			OrderItemRepository orderItemRepository,
			PaymentRepository paymentRepository,
			ProductUnitRepository productUnitRepository,
			WarrantyRepository warrantyRepository) {
		this.customerRepository = customerRepository;
		this.orderRepository = orderRepository;
		this.orderItemRepository = orderItemRepository;
		this.paymentRepository = paymentRepository;
		this.productUnitRepository = productUnitRepository;
		this.warrantyRepository = warrantyRepository;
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
		var order = new SalesOrder();
		order.setCustomer(customer);
		order.setCreatedAt(LocalDateTime.now());
		order.setStatus("PENDING");
		order.setTotalAmount(BigDecimal.ZERO);
		order = orderRepository.save(order);

		var total = BigDecimal.ZERO;
		if (request.items() != null) {
			for (OrderItemRequest itemRequest : request.items()) {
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
		}

		order.setTotalAmount(total);
		return toOrderResponse(orderRepository.save(order));
	}

	public OrderResponse getOrder(Integer orderId) {
		return toOrderResponse(findOrder(orderId));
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
		if ("CANCELLED".equals(targetStatus)
				&& paymentRepository.existsByOrderOrderIdAndStatusIn(
						orderId, List.of("PENDING", "SUCCESS", "PAID"))) {
			throw new ResourceConflictException(
					"Cancel or refund outstanding payments before cancelling the order");
		}
		order.setStatus(targetStatus);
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
		var payment = paymentRepository.findById(paymentId)
				.orElseThrow(() -> new ResourceNotFoundException("Payment", paymentId));
		var currentStatus = normalizePaymentStatus(payment.getStatus());
		var targetStatus = normalizeStatus(request.status(), PAYMENT_STATUSES, "payment");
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
		}
		return toPaymentResponse(paymentRepository.save(payment));
	}

	@Transactional
	public PaymentResponse createPayment(PaymentRequest request) {
		var initialStatus = normalizeStatus(request.status(), PAYMENT_STATUSES, "payment");
		if (!"PENDING".equals(initialStatus)) {
			throw new InvalidRequestException("New payments must start with PENDING status");
		}
		var payment = new Payment();
		payment.setOrder(findOrder(request.orderId()));
		payment.setAmount(request.amount());
		payment.setMethod(request.method().trim());
		payment.setStatus(initialStatus);
		return toPaymentResponse(paymentRepository.save(payment));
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
				productUnit.getCustomer() == null ? null : productUnit.getCustomer().getCustomerId(),
				productUnit.getSerialNumber(), productUnit.getSoldAt(), productUnit.getStatus());
	}

	private WarrantyResponse toWarrantyResponse(Warranty warranty) {
		return new WarrantyResponse(warranty.getWarrantyId(), warranty.getUnit().getUnitId(), warranty.getType(),
				warranty.getStartDate(), warranty.getEndDate(), warranty.getStatus());
	}
}
