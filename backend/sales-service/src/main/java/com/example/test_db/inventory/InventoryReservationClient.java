package com.example.test_db.inventory;

import java.util.List;
import java.net.http.HttpClient;
import java.time.Duration;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.http.client.JdkClientHttpRequestFactory;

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

    public void reserve(Integer orderId, Integer warehouseId, List<OrderItemRequest> items) {
        if (!enabled) {
            return;
        }
        try {
            for (var item : items) {
                client.post().uri("/api/inventory/reservations")
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(new ReservationPayload(orderId, warehouseId, item.variantId(), item.quantity()))
                        .retrieve().toBodilessEntity();
            }
        } catch (RestClientException exception) {
            release(orderId);
            throw new ResourceConflictException("Inventory reservation failed: " + exception.getMessage());
        }
    }

    public void commit(Integer orderId) {
        if (!enabled) {
            return;
        }
        try {
            client.post().uri("/api/inventory/reservations/{orderId}/commit", orderId)
                    .retrieve().toBodilessEntity();
        } catch (RestClientException exception) {
            throw new ResourceConflictException("Inventory commit failed: " + exception.getMessage());
        }
    }

    public void release(Integer orderId) {
        if (!enabled) {
            return;
        }
        try {
            client.delete().uri("/api/inventory/reservations/{orderId}", orderId)
                    .retrieve().toBodilessEntity();
        } catch (RestClientException ignored) {
            // Release is best effort after an order/payment failure.
        }
    }

    public void restock(Integer warehouseId, List<OrderItemRequest> items) {
        if (!enabled) {
            return;
        }
        try {
            for (var item : items) {
                client.post().uri("/api/inventory/transactions")
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(new TransactionPayload(warehouseId, item.variantId(), item.quantity(), "IN"))
                        .retrieve().toBodilessEntity();
            }
        } catch (RestClientException exception) {
            throw new ResourceConflictException("Inventory restock failed: " + exception.getMessage());
        }
    }

    private record ReservationPayload(Integer orderId, Integer warehouseId, Integer variantId, Integer quantity) {
    }

    private record TransactionPayload(Integer warehouseId, Integer variantId, Integer quantity, String type) {
    }
}
