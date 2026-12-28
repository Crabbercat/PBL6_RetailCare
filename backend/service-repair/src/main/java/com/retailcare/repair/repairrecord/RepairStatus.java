package com.retailcare.repair.repairrecord;

/** Status of a repair record and its valid transitions (DetailedSpecification 4.2). */
public enum RepairStatus {
    RECEIVED, DIAGNOSING, WAITING_FOR_CUSTOMER_APPROVAL, CANCELLED, REPAIRING, COMPLETED, UNREPAIRABLE, RETURNED;

    public boolean canMoveTo(RepairStatus next) {
        return switch (this) {
            case RECEIVED -> next == DIAGNOSING || next == CANCELLED;
            case DIAGNOSING -> next == WAITING_FOR_CUSTOMER_APPROVAL || next == UNREPAIRABLE;
            case WAITING_FOR_CUSTOMER_APPROVAL -> next == REPAIRING || next == CANCELLED;
            case REPAIRING -> next == COMPLETED || next == UNREPAIRABLE;
            case COMPLETED, CANCELLED, UNREPAIRABLE -> next == RETURNED;
            case RETURNED -> false;
        };
    }
}
