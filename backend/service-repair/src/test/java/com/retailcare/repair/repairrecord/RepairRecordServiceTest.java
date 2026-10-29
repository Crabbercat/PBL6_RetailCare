package com.retailcare.repair.repairrecord;

import com.retailcare.repair.api.model.CompleteRepairCommand;
import com.retailcare.repair.api.model.CustomerDecisionCommand;
import com.retailcare.repair.api.model.ErrorResult.CodeEnum;
import com.retailcare.repair.api.model.RecordDiagnosisCommand;
import com.retailcare.repair.api.model.RepairRecordResult;
import com.retailcare.repair.api.model.UpdateRepairStatusCommand;
import com.retailcare.repair.common.ApiException;
import com.retailcare.repair.idempotency.IdempotencyService;
import com.retailcare.repair.servicerequest.ServiceRequest;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mapstruct.factory.Mappers;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.AdditionalAnswers.returnsFirstArg;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** Check order (422 -> 404 -> 403 -> 409) and effects of each command; idempotency is tested in IdempotencyIT. */
@ExtendWith(MockitoExtension.class)
class RepairRecordServiceTest {

    private static final UUID KEY = UUID.randomUUID();
    private static final long REPAIR_ID = 9001L;
    private static final long TECHNICIAN = 7L;
    private static final long OTHER_TECHNICIAN = 8L;
    private static final long CUSTOMER = 42L;
    private static final long OTHER_CUSTOMER = 43L;

    @Mock
    private RepairRecordRepository records;
    @Mock
    private RepairHistoryRepository histories;
    @Mock
    private IdempotencyService idempotency;

    private RepairRecordService service;

    @BeforeEach
    void setUp() {
        service = new RepairRecordService(records, histories, Mappers.getMapper(RepairRecordMapper.class), idempotency);
        lenient().when(idempotency.execute(any(), any(), any(), any(), any(), any()))
                .thenAnswer(invocation -> invocation.<Supplier<?>>getArgument(5).get());
        lenient().when(histories.save(any())).thenAnswer(returnsFirstArg());
    }

    @Test
    void unrepairableWithoutNoteIsRejectedBeforeTheRecordIsRead() {
        assertError(() -> service.updateStatus(REPAIR_ID, KEY, status(TECHNICIAN, UpdateRepairStatusCommand.StatusEnum.UNREPAIRABLE)),
                CodeEnum.VALIDATION_ERROR);
        verifyNoInteractions(records);
    }

    @Test
    void repairIdOfTheBodyMustMatchThePath() {
        assertError(() -> service.updateStatus(1L, KEY, status(TECHNICIAN, UpdateRepairStatusCommand.StatusEnum.DIAGNOSING)),
                CodeEnum.VALIDATION_ERROR);
        verifyNoInteractions(idempotency, records);
    }

    @Test
    void missingRecordIsNotFound() {
        when(records.findLockedByRepairId(REPAIR_ID)).thenReturn(Optional.empty());

        assertError(() -> service.updateStatus(REPAIR_ID, KEY, status(TECHNICIAN, UpdateRepairStatusCommand.StatusEnum.DIAGNOSING)),
                CodeEnum.NOT_FOUND);
    }

    @Test
    void anyTechnicianTakesAReceivedRecord() {
        RepairRecord record = givenRecord(RepairStatus.RECEIVED, null);

        RepairRecordResult result = service.updateStatus(REPAIR_ID, KEY, status(OTHER_TECHNICIAN, UpdateRepairStatusCommand.StatusEnum.DIAGNOSING));

        assertThat(result.getStatus()).isEqualTo(RepairRecordResult.StatusEnum.DIAGNOSING);
        assertThat(record.getTechnicianId()).isEqualTo(OTHER_TECHNICIAN);
        assertThat(savedHistory().getUpdatedBy()).isEqualTo(OTHER_TECHNICIAN);
    }

    @Test
    void otherTechnicianIsForbiddenBeforeTheTransitionIsChecked() {
        givenRecord(RepairStatus.DIAGNOSING, TECHNICIAN);

        // DIAGNOSING -> RETURNED is also invalid, but 403 comes first
        assertError(() -> service.updateStatus(REPAIR_ID, KEY, status(OTHER_TECHNICIAN, UpdateRepairStatusCommand.StatusEnum.RETURNED)),
                CodeEnum.FORBIDDEN);
    }

    @Test
    void invalidTransitionChangesNothing() {
        RepairRecord record = givenRecord(RepairStatus.RECEIVED, TECHNICIAN);

        assertError(() -> service.recordDiagnosis(REPAIR_ID, KEY, diagnosis()), CodeEnum.INVALID_TRANSITION);
        assertThat(record.getStatus()).isEqualTo(RepairStatus.RECEIVED);
        assertThat(record.getDiagnosis()).isNull();
        verify(histories, never()).save(any());
    }

    @Test
    void unrepairableKeepsTheNoteInTheHistory() {
        givenRecord(RepairStatus.REPAIRING, TECHNICIAN);

        service.updateStatus(REPAIR_ID, KEY, status(TECHNICIAN, UpdateRepairStatusCommand.StatusEnum.UNREPAIRABLE).note("Bo mạch cháy"));

        assertThat(savedHistory().getNote()).isEqualTo("Bo mạch cháy");
    }

    @Test
    void diagnosisRecordsTheQuoteAndWaitsForTheCustomer() {
        givenRecord(RepairStatus.DIAGNOSING, TECHNICIAN);

        RepairRecordResult result = service.recordDiagnosis(REPAIR_ID, KEY, diagnosis());

        assertThat(result.getStatus()).isEqualTo(RepairRecordResult.StatusEnum.WAITING_FOR_CUSTOMER_APPROVAL);
        assertThat(result.getDiagnosis()).isEqualTo("Hỏng IC nguồn");
        assertThat(result.getType()).isEqualTo(RepairRecordResult.TypeEnum.REPAIR);
        assertThat(result.getCost()).isEqualByComparingTo("1500000");
    }

    @Test
    void completionRecordsTheResultAndTheTime() {
        givenRecord(RepairStatus.REPAIRING, TECHNICIAN);

        RepairRecordResult result = service.completeRepair(REPAIR_ID, KEY,
                new CompleteRepairCommand(REPAIR_ID, TECHNICIAN, "Đã thay IC nguồn"));

        assertThat(result.getStatus()).isEqualTo(RepairRecordResult.StatusEnum.COMPLETED);
        assertThat(result.getRepairResult()).isEqualTo("Đã thay IC nguồn");
        assertThat(result.getCompletedAt()).isNotNull();
    }

    @Test
    void onlyTheOwnerDecides() {
        givenRecord(RepairStatus.WAITING_FOR_CUSTOMER_APPROVAL, TECHNICIAN);

        assertError(() -> service.submitDecision(REPAIR_ID, KEY, decision(OTHER_CUSTOMER, CustomerDecisionCommand.DecisionEnum.APPROVE)),
                CodeEnum.FORBIDDEN);
    }

    @Test
    void approvalStartsTheRepairOnBehalfOfTheCustomer() {
        givenRecord(RepairStatus.WAITING_FOR_CUSTOMER_APPROVAL, TECHNICIAN);

        RepairRecordResult result = service.submitDecision(REPAIR_ID, KEY, decision(CUSTOMER, CustomerDecisionCommand.DecisionEnum.APPROVE));

        assertThat(result.getStatus()).isEqualTo(RepairRecordResult.StatusEnum.REPAIRING);
        assertThat(savedHistory().getUpdatedBy()).isEqualTo(CUSTOMER);
    }

    @Test
    void rejectionCancelsTheRecord() {
        givenRecord(RepairStatus.WAITING_FOR_CUSTOMER_APPROVAL, TECHNICIAN);

        RepairRecordResult result = service.submitDecision(REPAIR_ID, KEY, decision(CUSTOMER, CustomerDecisionCommand.DecisionEnum.REJECT));

        assertThat(result.getStatus()).isEqualTo(RepairRecordResult.StatusEnum.CANCELLED);
    }

    @Test
    void customerReadsOnlyOwnRecords() {
        RepairRecord record = newRecord(RepairStatus.DIAGNOSING, TECHNICIAN);
        when(records.findById(REPAIR_ID)).thenReturn(Optional.of(record));

        assertThat(service.get(REPAIR_ID, CUSTOMER).getStatus()).isNotNull();
        assertThat(service.get(REPAIR_ID, null).getStatus()).isNotNull();
        assertError(() -> service.get(REPAIR_ID, OTHER_CUSTOMER), CodeEnum.FORBIDDEN);
    }

    @Test
    void historyOfMissingRecordIsNotFound() {
        assertError(() -> service.history(REPAIR_ID), CodeEnum.NOT_FOUND);
    }

    private RepairRecord givenRecord(RepairStatus status, Long technicianId) {
        RepairRecord record = newRecord(status, technicianId);
        when(records.findLockedByRepairId(REPAIR_ID)).thenReturn(Optional.of(record));
        return record;
    }

    private static RepairRecord newRecord(RepairStatus status, Long technicianId) {
        ServiceRequest request = new ServiceRequest(CUSTOMER, TECHNICIAN, "Máy không lên nguồn");
        request.addItem(1503L, "Vỏ trầy");
        RepairRecord record = request.getItems().getFirst().getRepairRecord();
        record.setStatus(status);
        record.setTechnicianId(technicianId);
        return record;
    }

    private RepairHistory savedHistory() {
        ArgumentCaptor<RepairHistory> history = ArgumentCaptor.forClass(RepairHistory.class);
        verify(histories).save(history.capture());
        return history.getValue();
    }

    private static UpdateRepairStatusCommand status(long updatedBy, UpdateRepairStatusCommand.StatusEnum status) {
        return new UpdateRepairStatusCommand(REPAIR_ID, updatedBy, status);
    }

    private static RecordDiagnosisCommand diagnosis() {
        return new RecordDiagnosisCommand(REPAIR_ID, TECHNICIAN, "Hỏng IC nguồn",
                RecordDiagnosisCommand.TypeEnum.REPAIR, new BigDecimal("1500000"));
    }

    private static CustomerDecisionCommand decision(long customerId, CustomerDecisionCommand.DecisionEnum decision) {
        return new CustomerDecisionCommand(REPAIR_ID, customerId, decision);
    }

    private static void assertError(ThrowingCallable call, CodeEnum code) {
        assertThatThrownBy(call).isInstanceOfSatisfying(ApiException.class,
                e -> assertThat(e.result().getCode()).isEqualTo(code));
    }
}
