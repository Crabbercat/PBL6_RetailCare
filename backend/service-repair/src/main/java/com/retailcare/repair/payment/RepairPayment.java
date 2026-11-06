package com.retailcare.repair.payment;

import com.retailcare.repair.repairrecord.RepairRecord;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

@Entity
@Table(name = "repair_payments")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class RepairPayment {
    public enum Status { SUCCESS, FAILED, REFUNDED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long paymentId;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "repair_id")
    private RepairRecord repairRecord;

    private Long customerId;
    private BigDecimal amount;
    private String provider;
    private String providerTransactionId;
    private String idempotencyKey;

    @Enumerated(EnumType.STRING)
    private Status status;

    private OffsetDateTime createdAt;
    private OffsetDateTime updatedAt;

    public RepairPayment(RepairRecord repairRecord, Long customerId, BigDecimal amount, String idempotencyKey) {
        this.repairRecord = repairRecord;
        this.customerId = customerId;
        this.amount = amount;
        this.provider = "MOCK";
        this.providerTransactionId = "MOCK-REPAIR-" + java.util.UUID.randomUUID();
        this.idempotencyKey = idempotencyKey;
        this.status = Status.SUCCESS;
        this.createdAt = OffsetDateTime.now();
        this.updatedAt = this.createdAt;
    }
}
