package com.example.test_db.inventory;

import java.math.BigDecimal;

import java.util.List;
import java.net.http.HttpClient;
import java.time.Duration;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import com.fasterxml.jackson.annotation.JsonProperty;

import com.example.test_db.dto.OrderItemRequest;
import com.example.test_db.exception.ResourceConflictException;

@Component
public class InventoryReservationClient {
    private final RestClient client;
    private final boolean enabled;

    public InventoryReservationClient(
            @Value("${inventory.service.url}") String baseUrl,
            @Value("${inventory.connect-timeout-ms:2000}") long connectTimeoutMs,
            @Value("${inventory.read-timeout-ms:5000}") long readTimeoutMs) {
        this.enabled = baseUrl != null && !baseUrl.isBlank();
        var requestFactory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(Duration.ofMillis(connectTimeoutMs)).build());
        requestFactory.setReadTimeout(Duration.ofMillis(readTimeoutMs));
        this.client = RestClient.builder().requestFactory(requestFactory)
                .baseUrl(this.enabled ? baseUrl : "http://localhost").build();
    }

    public BigDecimal currentPrice(int variantId) {
        ensureConfigured();
        try {
            return client.get().uri("/api/product_variants/{id}/current-price", variantId)
                    .retrieve().body(BigDecimal.class);
        } catch (HttpClientErrorException.NotFound exception) {
            throw new ResourceConflictException("No current catalog price for variant " + variantId);
        } catch (RestClientException exception) {
            throw new ResourceConflictException("Unable to look up catalog price for variant " + variantId);
        }
    }

    public void reserve(Integer orderId, Integer warehouseId, List<OrderItemRequest> items) {
        reserveInternal(orderId, warehouseId, items, false);
    }

    public java.time.LocalDateTime reserveCheckout(Integer orderId, Integer warehouseId, List<OrderItemRequest> items) {
        return reserveInternal(orderId, warehouseId, items, true);
    }

    private java.time.LocalDateTime reserveInternal(Integer orderId, Integer warehouseId,
            List<OrderItemRequest> items, boolean checkout) {
        ensureConfigured();
        try {
            var response = client.post().uri("/api/inventory/reservations/batch")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(java.util.Map.of("items", items.stream()
                            .map(item -> new ReservationPayload(orderId, warehouseId, item.variantId(), item.quantity()))
                            .toList()))
                    .retrieve();
            if (!checkout) {
                response.toBodilessEntity();
                return null;
            }
            var reservations = response.body(ReservationExpiry[].class);
            if (reservations == null || reservations.length != items.size()) {
                throw new ResourceConflictException("Inventory did not return all reservations");
            }
            return java.util.Arrays.stream(reservations).map(ReservationExpiry::expiresAt)
                    .min(java.time.LocalDateTime::compareTo).orElseThrow();
        } catch (HttpClientErrorException exception) {
            throw rejected("reservation", exception);
        } catch (RestClientException exception) {
            throw new ResourceConflictException("Inventory reservation failed: " + exception.getMessage());
        }
    }

    private record ReservationExpiry(java.time.LocalDateTime expiresAt) {}

    public void commit(Integer orderId) {
        ensureConfigured();
        try {
            client.post().uri("/api/inventory/reservations/{orderId}/commit", orderId)
                    .retrieve().toBodilessEntity();
        } catch (HttpClientErrorException exception) {
            throw rejected("commit", exception);
        } catch (RestClientException exception) {
            throw new ResourceConflictException("Inventory commit failed: " + exception.getMessage());
        }
    }

    public void release(Integer orderId) {
        ensureConfigured();
        try {
            client.delete().uri("/api/inventory/reservations/{orderId}", orderId)
                    .retrieve().toBodilessEntity();
        } catch (HttpClientErrorException exception) {
            throw rejected("release", exception);
        } catch (RestClientException exception) {
            throw new ResourceConflictException("Inventory release failed: " + exception.getMessage());
        }
    }

    public void restock(String idempotencyKey, Integer warehouseId, Integer variantId, Integer quantity) {
        ensureConfigured();
        try {
            client.post().uri("/api/v1/inventory/transactions")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(new TransactionPayload(warehouseId, variantId, quantity, idempotencyKey, "IN"))
                    .retrieve().toBodilessEntity();
        } catch (HttpClientErrorException exception) {
            throw rejected("restock", exception);
        } catch (RestClientException exception) {
            throw new ResourceConflictException("Inventory restock failed: " + exception.getMessage());
        }
    }

    private InventoryOperationRejectedException rejected(String operation, HttpClientErrorException exception) {
        return new InventoryOperationRejectedException(
                "Inventory " + operation + " was rejected with HTTP " + exception.getStatusCode().value()
                            + ": " + exception.getStatusText());
    }

    private void ensureConfigured() {
        if (!enabled) {
            throw new ResourceConflictException("Inventory service URL is not configured");
        }
    }

    private record ReservationPayload(Integer orderId, Integer warehouseId, Integer variantId, Integer quantity) {
    }

    private record TransactionPayload(
            @JsonProperty("warehouse_id") Integer warehouseId,
            @JsonProperty("variant_id") Integer variantId,
            Integer quantity,
            @JsonProperty("idempotency_key") String idempotencyKey,
            String type) {
    }
}
