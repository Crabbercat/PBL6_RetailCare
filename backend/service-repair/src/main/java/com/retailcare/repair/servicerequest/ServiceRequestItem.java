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

    private String condition;

    // Each item has exactly one repair record, created with it in status RECEIVED.
    @OneToOne(mappedBy = "item", cascade = CascadeType.PERSIST)
    private RepairRecord repairRecord;

    ServiceRequestItem(ServiceRequest request, Long variantId, String condition, Long receivedBy) {
        this.request = request;
        this.variantId = variantId;
        this.condition = condition;
        this.repairRecord = new RepairRecord(this, receivedBy);
    }
}
