package com.retailcare.repair.common;

/**
 * Which user account a customer_id belongs to. customer_id is the Sales customer, not the user_id (chatbot spec H5),
 * so ownership is checked against Sales' customers.user_id.
 */
@FunctionalInterface
public interface CustomerAccounts {

    /** user_id linked to the customer, or null when the customer does not exist or has no account. */
    Long userIdOf(long customerId);
}
