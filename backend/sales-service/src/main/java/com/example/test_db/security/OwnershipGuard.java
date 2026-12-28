package com.example.test_db.security;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/** Enforces customer ownership using identity headers created by the Gateway. */
@Component
public class OwnershipGuard {
    private final JdbcTemplate jdbc;

    public OwnershipGuard(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Integer scopeCustomer(Integer requestedCustomerId) {
        Actor actor = actor();
        if (actor == null || !actor.isCustomer()) return requestedCustomerId;
        Integer ownedCustomerId = first("SELECT customer_id FROM customers WHERE user_id = ?", actor.userId());
        if (ownedCustomerId == null) throw forbidden("Tài khoản chưa có hồ sơ khách hàng");
        if (requestedCustomerId != null && !ownedCustomerId.equals(requestedCustomerId)) {
            throw forbidden("Không có quyền truy cập dữ liệu của khách hàng khác");
        }
        return ownedCustomerId;
    }

    public void requireCustomer(Integer customerId) {
        requireOwner("SELECT user_id FROM customers WHERE customer_id = ?", customerId,
                "Không có quyền truy cập khách hàng này");
    }

    public Integer checkoutCustomer() {
        Actor actor = actor();
        if (actor == null || !actor.isCustomer()) throw forbidden("Customer authentication is required");
        return scopeCustomer(null);
    }

    /** Returns the authenticated customer user id when the request is made by a customer. */
    public Integer currentCustomerUserId() {
        Actor actor = actor();
        return actor != null && actor.isCustomer() ? actor.userId() : null;
    }

    public void requireOrder(Integer orderId) {
        requireOwner("SELECT c.user_id FROM orders o JOIN customers c ON c.customer_id = o.customer_id WHERE o.order_id = ?",
                orderId, "Không có quyền truy cập đơn hàng này");
    }

    public void requireOrderItem(Integer orderItemId) {
        requireOwner("SELECT c.user_id FROM order_items oi JOIN orders o ON o.order_id = oi.order_id "
                + "JOIN customers c ON c.customer_id = o.customer_id WHERE oi.order_item_id = ?",
                orderItemId, "Không có quyền truy cập dòng đơn hàng này");
    }

    public void requirePayment(Integer paymentId) {
        requireOwner("SELECT c.user_id FROM payments p JOIN orders o ON o.order_id = p.order_id "
                + "JOIN customers c ON c.customer_id = o.customer_id WHERE p.payment_id = ?",
                paymentId, "Không có quyền truy cập thanh toán này");
    }

    public void requireProductUnit(Integer unitId) {
        requireOwner("SELECT c.user_id FROM product_units u JOIN customers c ON c.customer_id = u.customer_id WHERE u.unit_id = ?",
                unitId, "Không có quyền truy cập thiết bị này");
    }

    public void requireProductUnitBySerial(String serialNumber) {
        requireOwner("SELECT c.user_id FROM product_units u JOIN customers c ON c.customer_id = u.customer_id WHERE u.serial_number = ?",
                serialNumber, "Không có quyền truy cập thiết bị này");
    }

    public void requireWarranty(Integer warrantyId) {
        requireOwner("SELECT c.user_id FROM warranties w JOIN product_units u ON u.unit_id = w.unit_id "
                + "JOIN customers c ON c.customer_id = u.customer_id WHERE w.warranty_id = ?",
                warrantyId, "Không có quyền truy cập bảo hành này");
    }

    public void requireWarrantyBySerial(String serialNumber) {
        requireOwner("SELECT c.user_id FROM product_units u "
                + "JOIN customers c ON c.customer_id = u.customer_id WHERE u.serial_number = ?",
                serialNumber, "Không có quyền truy cập bảo hành này");
    }

    public void requireManager() {
        authenticatedUser();
        if (actor().roleId() > 2) throw forbidden("Manager required");
    }

    public void requireAdmin() {
        authenticatedUser();
        if (actor().roleId() != 1) throw forbidden("Admin required");
    }

    public int authenticatedUser() {
        Actor a = actor();
        if (a == null || a.userId() <= 0 || a.roleId() < 1 || a.roleId() > 4) throw forbidden("Authentication required");
        return a.userId();
    }

    public void requireCase(int id) {
        requireOwner("SELECT c.user_id FROM payment_cases p JOIN orders o ON p.order_id=o.order_id JOIN customers c ON o.customer_id=c.customer_id WHERE p.case_id=?",id,"Case not accessible");
    }

    public void requireStaff() {
        Actor actor = actor();
        if (actor != null && actor.isCustomer()) throw forbidden("Quyền nhân viên là bắt buộc");
    }

    public void requireAuthenticatedStaff() {
        Actor actor = actor();
        if (actor == null || actor.roleId() < 1 || actor.roleId() > 3) {
            throw forbidden("Quyền nhân viên là bắt buộc");
        }
    }

    private void requireOwner(String sql, Object id, String message) {
        Actor actor = actor();
        if (actor == null || !actor.isCustomer()) return;
        Integer ownerUserId = first(sql, id);
        if (ownerUserId == null || !actor.userId().equals(ownerUserId)) throw forbidden(message);
    }

    private Integer first(String sql, Object id) {
        return jdbc.query(sql, (rs, rowNum) -> rs.getObject(1, Integer.class), id)
                .stream().filter(java.util.Objects::nonNull).findFirst().orElse(null);
    }

    private Actor actor() {
        var attributes = RequestContextHolder.getRequestAttributes();
        if (!(attributes instanceof ServletRequestAttributes servletAttributes)) return null;
        HttpServletRequest request = servletAttributes.getRequest();
        try {
            String user = request.getHeader("X-RetailCare-User-Id");
            String role = request.getHeader("X-RetailCare-Role-Id");
            if (user == null || role == null) throw forbidden("Authentication required");
            Actor actor = new Actor(Integer.valueOf(user), Integer.valueOf(role));
            if (actor.userId() <= 0 || actor.roleId() < 1 || actor.roleId() > 4)
                throw forbidden("Invalid Sales role or user");
            return actor;
        } catch (NumberFormatException ignored) {
            throw forbidden("Identity headers không hợp lệ");
        }
    }

    private static ForbiddenException forbidden(String message) {
        return new ForbiddenException(message);
    }

    private record Actor(Integer userId, Integer roleId) {
        boolean isCustomer() { return roleId == 4; }
    }
}
