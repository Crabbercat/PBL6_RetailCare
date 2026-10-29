package com.retailcare.repair.repairrecord;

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
import org.hibernate.annotations.CreationTimestamp;

import java.time.OffsetDateTime;

/** One status change of a repair record; rows are only ever inserted. */
@Entity
@Table(name = "repair_history")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class RepairHistory {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long historyId;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "repair_id")
    private RepairRecord repairRecord;

    private Long updatedBy;

    @Enumerated(EnumType.STRING)
    private RepairStatus status;

    private String note;

    @CreationTimestamp
    private OffsetDateTime createdAt;

    public RepairHistory(RepairRecord repairRecord, RepairStatus status, Long updatedBy, String note) {
        this.repairRecord = repairRecord;
        this.status = status;
        this.updatedBy = updatedBy;
        this.note = note;
    }
}
