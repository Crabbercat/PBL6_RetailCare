package com.retailcare.repair.repairrecord;

import com.retailcare.repair.servicerequest.ServiceRequestItem;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "repair_records")
@Getter
@Setter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class RepairRecord {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long repairId;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "item_id")
    @Setter(AccessLevel.NONE)
    private ServiceRequestItem item;

    private Long technicianId;

    private String diagnosis;

    @Enumerated(EnumType.STRING)
    private RepairType type;

    private BigDecimal cost;

    private String repairResult;

    @Enumerated(EnumType.STRING)
    private RepairStatus status;

    private OffsetDateTime completedAt;

    private OffsetDateTime handedOverAt;

    // Only used to insert the RECEIVED row together with the record; history is read through RepairHistoryRepository.
    @OneToMany(mappedBy = "repairRecord", cascade = CascadeType.PERSIST)
    @Getter(AccessLevel.NONE)
    @Setter(AccessLevel.NONE)
    private List<RepairHistory> history = new ArrayList<>();

    /** A new record is RECEIVED and has no technician until one takes the job (RECEIVED -> DIAGNOSING). */
    public RepairRecord(ServiceRequestItem item, Long receivedBy) {
        this.item = item;
        this.status = RepairStatus.RECEIVED;
        history.add(new RepairHistory(this, RepairStatus.RECEIVED, receivedBy, null));
    }

    public Long getCustomerId() {
        return item.getRequest().getCustomerId();
    }
}
