package com.retailcare.repair.servicerequest;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.CreationTimestamp;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "service_requests")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ServiceRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long requestId;

    private Long customerId;

    private Long createdBy;

    private String description;

    @CreationTimestamp
    private OffsetDateTime createdAt;

    // Saving the request inserts its items, their repair records and the first history rows.
    @OneToMany(mappedBy = "request", cascade = CascadeType.PERSIST)
    @OrderBy("itemId")
    private List<ServiceRequestItem> items = new ArrayList<>();

    public ServiceRequest(Long customerId, Long createdBy, String description) {
        this.customerId = customerId;
        this.createdBy = createdBy;
        this.description = description;
    }

    public void addItem(Long variantId, String condition) {
        items.add(new ServiceRequestItem(this, variantId, condition, createdBy));
    }

    public void addItem(Long variantId, Long unitId, String condition) {
        addItem(variantId, unitId, null, null, null, condition);
    }

    public void addItem(
            Long variantId,
            Long unitId,
            String serialNumber,
            String warrantyStatus,
            Boolean warrantyCovered,
            String condition) {
        items.add(new ServiceRequestItem(this, variantId, unitId, serialNumber,
                warrantyStatus, warrantyCovered, condition, createdBy));
    }
}
