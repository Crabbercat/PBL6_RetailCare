package com.example.test_db.controller;

import java.util.UUID;
import com.example.test_db.dto.CheckoutRequest;
import com.example.test_db.dto.CheckoutResponse;
import com.example.test_db.exception.InvalidRequestException;
import com.example.test_db.service.SalesManagementService;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
public class CheckoutController {
    private final SalesManagementService sales;
    private final String gatewayToken;

    public CheckoutController(SalesManagementService sales, @Value("${CHECKOUT_GATEWAY_TOKEN:}") String gatewayToken) {
        this.sales = sales;
        this.gatewayToken = gatewayToken;
    }

    @PostMapping("/checkout")
    public ResponseEntity<CheckoutResponse> checkout(@RequestHeader(value = "Idempotency-Key", required = false) String key,
            @RequestHeader(value = "X-RetailCare-Checkout-Token", required = false) String token,
            @Valid @RequestBody CheckoutRequest request) {
        requireGateway(token);
        try {
            if (key == null || !UUID.fromString(key).toString().equalsIgnoreCase(key)) {
                throw new IllegalArgumentException();
            }
        } catch (IllegalArgumentException exception) {
            throw new InvalidRequestException("Idempotency-Key must be a UUID");
        }
        var result = sales.checkout(key.toLowerCase(java.util.Locale.ROOT), request);
        return "RESERVING".equals(result.checkoutStatus())
                ? ResponseEntity.accepted().body(result)
                : ResponseEntity.ok(result);
    }

    @GetMapping("/checkout/{orderId}")
    public CheckoutResponse status(@PathVariable Integer orderId,
            @RequestHeader(value = "X-RetailCare-Checkout-Token", required = false) String token) {
        requireGateway(token);
        return sales.checkoutStatus(orderId);
    }

    @PostMapping("/orders/{orderId}/cancel")
    public CheckoutResponse cancel(@PathVariable Integer orderId,
            @RequestHeader(value = "X-RetailCare-Checkout-Token", required = false) String token) {
        requireGateway(token);
        return sales.cancelCheckout(orderId);
    }

    private void requireGateway(String token) {
        if (gatewayToken.isBlank()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Checkout gateway authentication is not configured");
        }
        if (token == null || !java.security.MessageDigest.isEqual(
                gatewayToken.getBytes(java.nio.charset.StandardCharsets.UTF_8),
                token.getBytes(java.nio.charset.StandardCharsets.UTF_8))) {
            throw new com.example.test_db.security.ForbiddenException("Untrusted checkout caller");
        }
    }
}
