package com.retailcare.repair.repairrecord;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class RepairStatusTest {

    // DetailedSpecification 4.2
    private static final Set<String> ALLOWED = Set.of(
            "RECEIVED>DIAGNOSING", "RECEIVED>CANCELLED",
            "DIAGNOSING>WAITING_FOR_CUSTOMER_APPROVAL", "DIAGNOSING>UNREPAIRABLE",
            "WAITING_FOR_CUSTOMER_APPROVAL>REPAIRING", "WAITING_FOR_CUSTOMER_APPROVAL>CANCELLED",
            "REPAIRING>COMPLETED", "REPAIRING>UNREPAIRABLE",
            "COMPLETED>RETURNED", "CANCELLED>RETURNED", "UNREPAIRABLE>RETURNED");

    @ParameterizedTest
    @EnumSource(RepairStatus.class)
    void allowsExactlyTheTransitionsOfTheSpecification(RepairStatus from) {
        for (RepairStatus to : RepairStatus.values()) {
            assertThat(from.canMoveTo(to)).as("%s -> %s", from, to).isEqualTo(ALLOWED.contains(from + ">" + to));
        }
    }
}
