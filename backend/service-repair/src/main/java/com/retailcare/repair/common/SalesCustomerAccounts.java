package com.retailcare.repair.common;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

/**
 * Looks the customer up in Sales over the internal network ({@code GET /api/customers/{id}}). Any other failure
 * propagates and the request ends in 500: ownership that cannot be checked is refused, never assumed.
 */
@Component
public class SalesCustomerAccounts implements CustomerAccounts {

    private final RestClient client;

    public SalesCustomerAccounts(RestClient.Builder builder, @Value("${repair.sales.url}") String salesUrl) {
        this.client = builder.baseUrl(salesUrl.replaceAll("/+$", "")).build();
    }

    @Override
    public Long userIdOf(long customerId) {
        try {
            Customer customer = client.get().uri("/api/customers/{customerId}", customerId).retrieve().body(Customer.class);
            return customer == null || customer.userId() == null ? null : customer.userId().longValue();
        } catch (HttpClientErrorException.NotFound e) {
            return null;
        }
    }

    private record Customer(Integer customerId, Integer userId) {
    }
}
