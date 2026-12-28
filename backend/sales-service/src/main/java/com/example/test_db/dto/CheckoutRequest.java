package com.example.test_db.dto;

import java.util.List;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record CheckoutRequest(
        @NotEmpty @Size(max = 50) List<@NotNull @Valid Item> items,
        @NotNull Method paymentMethod, @Size(max=40) String coupon, @Positive java.math.BigDecimal expectedTotal) {
    public CheckoutRequest(List<Item> items, Method method, String code) { this(items, method, code, null); }
    public CheckoutRequest(List<Item> items, Method paymentMethod) { this(items, paymentMethod, null); }
    public record Item(@NotNull @Positive Integer variantId, @NotNull @Positive Integer quantity) {}
    public enum Method { COD, BANK_TRANSFER }
}
