package com.retailcare.repair.common;

import java.util.Set;

/**
 * The caller, from the headers the API Gateway sets after verifying the access token and stripping client copies
 * (prerequisite P1). Identity fields of the body (created_by, updated_by, customer_id) are never trusted.
 * A Customer owns the requests whose customer_id is linked to their user_id in Sales (see {@link CustomerAccounts}).
 */
public record Caller(long userId, Role role) {

    public static final String USER_ID_HEADER = "X-RetailCare-User-Id";
    public static final String ROLE_ID_HEADER = "X-RetailCare-Role-Id";
    public static final Set<String> HEADERS = Set.of(USER_ID_HEADER, ROLE_ID_HEADER);

    private static final String ROLE_NOT_ALLOWED = "Vai trò không được phép thực hiện thao tác này";

    public enum Role { TECHNICIAN, CUSTOMER }

    /** Identity role ids: 1 ADMIN, 2 MANAGER, 3 STAFF act as Technician, 4 CUSTOMER; any other role is refused. */
    public static Caller of(long userId, int roleId) {
        Role role = switch (roleId) {
            case 1, 2, 3 -> Role.TECHNICIAN;
            case 4 -> Role.CUSTOMER;
            default -> throw ApiException.forbidden(ROLE_NOT_ALLOWED);
        };
        return new Caller(userId, role);
    }

    public static Caller technician(long userId) {
        return new Caller(userId, Role.TECHNICIAN);
    }

    public static Caller customer(long userId) {
        return new Caller(userId, Role.CUSTOMER);
    }

    public boolean isCustomer() {
        return role == Role.CUSTOMER;
    }

    public void requireTechnician() {
        if (role != Role.TECHNICIAN) {
            throw ApiException.forbidden(ROLE_NOT_ALLOWED);
        }
    }

    public void requireCustomer() {
        if (role != Role.CUSTOMER) {
            throw ApiException.forbidden(ROLE_NOT_ALLOWED);
        }
    }

    /** A Technician may act on any customer; a Customer only when customerId is linked to their own account. */
    public void requireOwnerOf(Long customerId, CustomerAccounts accounts, String message) {
        if (isCustomer() && (customerId == null || !Long.valueOf(userId).equals(accounts.userIdOf(customerId)))) {
            throw ApiException.forbidden(message);
        }
    }
}
