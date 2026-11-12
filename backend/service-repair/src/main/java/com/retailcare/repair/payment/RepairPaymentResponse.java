package com.retailcare.repair.payment;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

public record RepairPaymentResponse(Long paymentId, Long repairId, Long customerId, BigDecimal amount,
                                    String provider, String providerTransactionId, String status,
                                    OffsetDateTime createdAt) {
    static RepairPaymentResponse from(RepairPayment payment) {
        return new RepairPaymentResponse(payment.getPaymentId(), payment.getRepairRecord().getRepairId(),
                payment.getCustomerId(), payment.getAmount(), payment.getProvider(),
                payment.getProviderTransactionId(), payment.getStatus().name(), payment.getCreatedAt());
    }
}
