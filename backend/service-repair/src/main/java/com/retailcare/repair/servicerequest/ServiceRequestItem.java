package com.retailcare.repair.servicerequest;

import com.retailcare.repair.repairrecord.RepairRecord;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Column;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "service_request_items")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ServiceRequestItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long itemId;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "request_id")
    private ServiceRequest request;

    private Long variantId;
    private Long unitId;

    @Column(length = 100)
    private String serialNumber;

    @Column(length = 20)
    private String warrantyStatus;

    private Boolean warrantyCovered;

    private String condition;

    // Each item has exactly one repair record, created with it in status RECEIVED.
    @OneToOne(mappedBy = "item", cascade = CascadeType.PERSIST)
    private RepairRecord repairRecord;

    ServiceRequestItem(ServiceRequest request, Long variantId, String condition, Long receivedBy) {
        this(request, variantId, null, null, null, null, condition, receivedBy);
    }

    ServiceRequestItem(ServiceRequest request, Long variantId, Long unitId, String condition, Long receivedBy) {
        this(request, variantId, unitId, null, null, null, condition, receivedBy);
    }

    ServiceRequestItem(ServiceRequest request, Long variantId, Long unitId, String serialNumber,
            String warrantyStatus, Boolean warrantyCovered, String condition, Long receivedBy) {
        this.request = request;
        this.unitId = unitId;
        this.variantId = variantId;
        this.serialNumber = serialNumber;
        this.warrantyStatus = warrantyStatus;
        this.warrantyCovered = warrantyCovered;
        this.condition = condition;
        this.repairRecord = new RepairRecord(this, receivedBy);
    }
}
