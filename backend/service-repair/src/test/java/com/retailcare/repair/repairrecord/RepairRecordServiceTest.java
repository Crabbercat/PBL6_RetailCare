package com.retailcare.repair.repairrecord;

import com.retailcare.repair.api.model.CompleteRepairCommand;
import com.retailcare.repair.api.model.CustomerDecisionCommand;
import com.retailcare.repair.api.model.ErrorResult.CodeEnum;
import com.retailcare.repair.api.model.RecordDiagnosisCommand;
import com.retailcare.repair.api.model.RepairRecordResult;
import com.retailcare.repair.api.model.UpdateRepairStatusCommand;
import com.retailcare.repair.common.ApiException;
import com.retailcare.repair.common.Caller;
import com.retailcare.repair.common.CustomerAccounts;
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
import java.util.Map;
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

/**
 * Role of the caller first, then check order (422 -> 404 -> 403 -> 409) and effects of each command; idempotency is
 * tested in IdempotencyIT. The acting user always comes from the Caller, never from the body.
 */
@ExtendWith(MockitoExtension.class)
class RepairRecordServiceTest {

    private static final UUID KEY = UUID.randomUUID();
    private static final long REPAIR_ID = 9001L;
    private static final long TECHNICIAN = 7L;
    private static final long OTHER_TECHNICIAN = 8L;
    private static final long CUSTOMER = 42L;
    private static final long OTHER_CUSTOMER = 43L;
    /** Sales accounts: customer 42 belongs to user 420, customer 43 to user 430. */
    private static final long CUSTOMER_USER = 420L;
    private static final long OTHER_CUSTOMER_USER = 430L;
    private static final CustomerAccounts ACCOUNTS = Map.of(CUSTOMER, CUSTOMER_USER, OTHER_CUSTOMER, OTHER_CUSTOMER_USER)::get;

    @Mock
    private RepairRecordRepository records;
    @Mock
    private RepairHistoryRepository histories;
    @Mock
    private IdempotencyService idempotency;

    private RepairRecordService service;

    @BeforeEach
    void setUp() {
        service = new RepairRecordService(records, histories, Mappers.getMapper(RepairRecordMapper.class), idempotency, ACCOUNTS);
        lenient().when(idempotency.execute(any(), any(), any(), any(), any(), any()))
                .thenAnswer(invocation -> invocation.<Supplier<?>>getArgument(5).get());
        lenient().when(histories.save(any())).thenAnswer(returnsFirstArg());
    }

    @Test
    void unrepairableWithoutNoteIsRejectedBeforeTheRecordIsRead() {
        assertError(() -> service.updateStatus(Caller.technician(TECHNICIAN), REPAIR_ID, KEY, status(UpdateRepairStatusCommand.StatusEnum.UNREPAIRABLE)),
                CodeEnum.VALIDATION_ERROR);
        verifyNoInteractions(records);
    }

    @Test
    void repairIdOfTheBodyMustMatchThePath() {
        assertError(() -> service.updateStatus(Caller.technician(TECHNICIAN), 1L, KEY, status(UpdateRepairStatusCommand.StatusEnum.DIAGNOSING)),
                CodeEnum.VALIDATION_ERROR);
        verifyNoInteractions(idempotency, records);
    }

    @Test
    void missingRecordIsNotFound() {
        when(records.findLockedByRepairId(REPAIR_ID)).thenReturn(Optional.empty());

        assertError(() -> service.updateStatus(Caller.technician(TECHNICIAN), REPAIR_ID, KEY, status(UpdateRepairStatusCommand.StatusEnum.DIAGNOSING)),
                CodeEnum.NOT_FOUND);
    }

    @Test
    void anyTechnicianTakesAReceivedRecord() {
        RepairRecord record = givenRecord(RepairStatus.RECEIVED, null);

        RepairRecordResult result = service.updateStatus(Caller.technician(OTHER_TECHNICIAN), REPAIR_ID, KEY, status(UpdateRepairStatusCommand.StatusEnum.DIAGNOSING));

        assertThat(result.getStatus()).isEqualTo(RepairRecordResult.StatusEnum.DIAGNOSING);
        assertThat(record.getTechnicianId()).isEqualTo(OTHER_TECHNICIAN);
        assertThat(savedHistory().getUpdatedBy()).isEqualTo(OTHER_TECHNICIAN);
    }

    @Test
    void otherTechnicianIsForbiddenBeforeTheTransitionIsChecked() {
        givenRecord(RepairStatus.DIAGNOSING, TECHNICIAN);

        // DIAGNOSING -> UNREPAIRABLE by another technician: 403 comes first
        assertError(() -> service.updateStatus(Caller.technician(OTHER_TECHNICIAN), REPAIR_ID, KEY,
                status(UpdateRepairStatusCommand.StatusEnum.UNREPAIRABLE).note("Hỏng main")),
                CodeEnum.FORBIDDEN);
    }

    @Test
    void technicianHandoverRecordsTimestampAndAwaitsCustomerConfirmation() {
        RepairRecord record = givenRecord(RepairStatus.COMPLETED, TECHNICIAN);
        record.setCost(BigDecimal.ZERO);

        RepairRecordResult result = service.updateStatus(Caller.technician(TECHNICIAN), REPAIR_ID, KEY,
                status(UpdateRepairStatusCommand.StatusEnum.RETURNED));

        assertThat(result.getStatus()).isEqualTo(RepairRecordResult.StatusEnum.COMPLETED);
        assertThat(result.getHandedOverAt()).isNotNull();
        assertThat(record.getStatus()).isEqualTo(RepairStatus.COMPLETED);
        assertThat(record.getHandedOverAt()).isNotNull();
        assertThat(savedHistory().getUpdatedBy()).isEqualTo(TECHNICIAN);
    }

    @Test
    void customerCannotConfirmReturnedBeforeTechnicianConfirmsHandover() {
        RepairRecord record = givenRecord(RepairStatus.COMPLETED, TECHNICIAN);
        record.setCost(BigDecimal.ZERO);

        assertError(() -> service.updateStatus(Caller.customer(CUSTOMER_USER), REPAIR_ID, KEY,
                status(UpdateRepairStatusCommand.StatusEnum.RETURNED)),
                CodeEnum.VALIDATION_ERROR);
        verify(histories, never()).save(any());
    }

    @Test
    void owningCustomerConfirmsReturnedAfterTechnicianHandover() {
        RepairRecord record = givenRecord(RepairStatus.COMPLETED, TECHNICIAN);
        record.setCost(BigDecimal.ZERO);
        record.setHandedOverAt(java.time.OffsetDateTime.now().minusMinutes(5));

        RepairRecordResult result = service.updateStatus(Caller.customer(CUSTOMER_USER), REPAIR_ID, KEY,
                status(UpdateRepairStatusCommand.StatusEnum.RETURNED));

        assertThat(result.getStatus()).isEqualTo(RepairRecordResult.StatusEnum.RETURNED);
        assertThat(savedHistory().getUpdatedBy()).isEqualTo(CUSTOMER_USER);
    }

    @Test
    void otherCustomerCannotConfirmReturned() {
        RepairRecord record = givenRecord(RepairStatus.COMPLETED, TECHNICIAN);
        record.setHandedOverAt(java.time.OffsetDateTime.now().minusMinutes(5));

        assertError(() -> service.updateStatus(Caller.customer(OTHER_CUSTOMER_USER), REPAIR_ID, KEY,
                status(UpdateRepairStatusCommand.StatusEnum.RETURNED)),
                CodeEnum.FORBIDDEN);
    }

    @Test
    void customerCannotConfirmCompletedReturnBeforePayingInFull() {
        var paymentRepo = org.mockito.Mockito.mock(com.retailcare.repair.payment.RepairPaymentRepository.class);
        var paymentAware = new RepairRecordService(records, histories, Mappers.getMapper(RepairRecordMapper.class),
                idempotency, ACCOUNTS, paymentRepo);
        RepairRecord record = givenRecord(RepairStatus.COMPLETED, TECHNICIAN);
        record.setCost(new BigDecimal("1500000"));
        record.setHandedOverAt(java.time.OffsetDateTime.now().minusMinutes(5));
        when(paymentRepo.findByRepairRecordRepairIdOrderByCreatedAtAsc(any())).thenReturn(java.util.List.of());

        assertError(() -> paymentAware.updateStatus(Caller.customer(CUSTOMER_USER), REPAIR_ID, KEY,
                status(UpdateRepairStatusCommand.StatusEnum.RETURNED)),
                CodeEnum.VALIDATION_ERROR);
        verify(histories, never()).save(any());
    }

    @Test
    void autoConfirmOverdueReturnsMarksHandedOverRecordsAsReturned() {
        ServiceRequest request = new ServiceRequest(CUSTOMER, TECHNICIAN, "Sửa nguồn");
        request.addItem(1503L, "Vỏ trầy");
        RepairRecord overdue = request.getItems().getFirst().getRepairRecord();
        overdue.setStatus(RepairStatus.COMPLETED);
        overdue.setCost(BigDecimal.ZERO);
        overdue.setHandedOverAt(java.time.OffsetDateTime.now().minusHours(25));
        when(records.findByStatusInAndHandedOverAtBefore(any(), any()))
                .thenReturn(java.util.List.of(overdue));
        when(records.findLockedByRepairId(any())).thenReturn(Optional.of(overdue));

        int count = service.autoConfirmOverdueReturns(java.time.Duration.ofHours(24));

        assertThat(count).isEqualTo(1);
        assertThat(overdue.getStatus()).isEqualTo(RepairStatus.RETURNED);
        assertThat(savedHistory().getNote()).contains("24");
    }

    @Test
    void invalidTransitionChangesNothing() {
        RepairRecord record = givenRecord(RepairStatus.RECEIVED, TECHNICIAN);

        assertError(() -> service.recordDiagnosis(Caller.technician(TECHNICIAN), REPAIR_ID, KEY, diagnosis()), CodeEnum.INVALID_TRANSITION);
        assertThat(record.getStatus()).isEqualTo(RepairStatus.RECEIVED);
        assertThat(record.getDiagnosis()).isNull();
        verify(histories, never()).save(any());
    }

    @Test
    void unrepairableKeepsTheNoteInTheHistory() {
        givenRecord(RepairStatus.REPAIRING, TECHNICIAN);

        service.updateStatus(Caller.technician(TECHNICIAN), REPAIR_ID, KEY, status(UpdateRepairStatusCommand.StatusEnum.UNREPAIRABLE).note("Bo mạch cháy"));

        assertThat(savedHistory().getNote()).isEqualTo("Bo mạch cháy");
    }

    @Test
    void diagnosisRecordsTheQuoteAndWaitsForTheCustomer() {
        givenRecord(RepairStatus.DIAGNOSING, TECHNICIAN);

        RepairRecordResult result = service.recordDiagnosis(Caller.technician(TECHNICIAN), REPAIR_ID, KEY, diagnosis());

        assertThat(result.getStatus()).isEqualTo(RepairRecordResult.StatusEnum.WAITING_FOR_CUSTOMER_APPROVAL);
        assertThat(result.getDiagnosis()).isEqualTo("Hỏng IC nguồn");
        assertThat(result.getType()).isEqualTo(RepairRecordResult.TypeEnum.REPAIR);
        assertThat(result.getCost()).isEqualByComparingTo("1500000");
    }

    @Test
    void completionRecordsTheResultAndTheTime() {
        givenRecord(RepairStatus.REPAIRING, TECHNICIAN);

        RepairRecordResult result = service.completeRepair(Caller.technician(TECHNICIAN), REPAIR_ID, KEY,
                new CompleteRepairCommand(REPAIR_ID, "Đã thay IC nguồn"));

        assertThat(result.getStatus()).isEqualTo(RepairRecordResult.StatusEnum.COMPLETED);
        assertThat(result.getRepairResult()).isEqualTo("Đã thay IC nguồn");
        assertThat(result.getCompletedAt()).isNotNull();
    }

    @Test
    void onlyTheOwnerDecides() {
        givenRecord(RepairStatus.WAITING_FOR_CUSTOMER_APPROVAL, TECHNICIAN);

        assertError(() -> service.submitDecision(Caller.customer(OTHER_CUSTOMER_USER), REPAIR_ID, KEY, decision(CustomerDecisionCommand.DecisionEnum.APPROVE)),
                CodeEnum.FORBIDDEN);
    }

    @Test
    void approvalStartsTheRepairOnBehalfOfTheCustomer() {
        givenRecord(RepairStatus.WAITING_FOR_CUSTOMER_APPROVAL, TECHNICIAN);

        RepairRecordResult result = service.submitDecision(Caller.customer(CUSTOMER_USER), REPAIR_ID, KEY, decision(CustomerDecisionCommand.DecisionEnum.APPROVE));

        assertThat(result.getStatus()).isEqualTo(RepairRecordResult.StatusEnum.REPAIRING);
        assertThat(savedHistory().getUpdatedBy()).isEqualTo(CUSTOMER);
    }

    @Test
    void rejectionCancelsTheRecord() {
        givenRecord(RepairStatus.WAITING_FOR_CUSTOMER_APPROVAL, TECHNICIAN);

        RepairRecordResult result = service.submitDecision(Caller.customer(CUSTOMER_USER), REPAIR_ID, KEY, decision(CustomerDecisionCommand.DecisionEnum.REJECT));

        assertThat(result.getStatus()).isEqualTo(RepairRecordResult.StatusEnum.CANCELLED);
    }

    @Test
    void customerReadsOnlyOwnRecords() {
        RepairRecord record = newRecord(RepairStatus.DIAGNOSING, TECHNICIAN);
        when(records.findById(REPAIR_ID)).thenReturn(Optional.of(record));

        assertThat(service.get(Caller.customer(CUSTOMER_USER), REPAIR_ID).getStatus()).isNotNull();
        assertThat(service.get(Caller.technician(OTHER_TECHNICIAN), REPAIR_ID).getStatus()).isNotNull();
        assertError(() -> service.get(Caller.customer(OTHER_CUSTOMER_USER), REPAIR_ID), CodeEnum.FORBIDDEN);
    }

    @Test
    void historyOfMissingRecordIsNotFound() {
        assertError(() -> service.history(Caller.technician(TECHNICIAN), REPAIR_ID), CodeEnum.NOT_FOUND);
    }

    @Test
    void customerCannotRunTechnicianCommands() {
        Caller customer = Caller.customer(CUSTOMER_USER);

        assertError(() -> service.updateStatus(customer, REPAIR_ID, KEY, status(UpdateRepairStatusCommand.StatusEnum.DIAGNOSING)),
                CodeEnum.FORBIDDEN);
        assertError(() -> service.recordDiagnosis(customer, REPAIR_ID, KEY, diagnosis()), CodeEnum.FORBIDDEN);
        assertError(() -> service.completeRepair(customer, REPAIR_ID, KEY, new CompleteRepairCommand(REPAIR_ID, "Xong")),
                CodeEnum.FORBIDDEN);
        verifyNoInteractions(idempotency, records);
    }

    @Test
    void technicianCannotDecideForTheCustomer() {
        assertError(() -> service.submitDecision(Caller.technician(TECHNICIAN), REPAIR_ID, KEY,
                decision(CustomerDecisionCommand.DecisionEnum.APPROVE)), CodeEnum.FORBIDDEN);
        verifyNoInteractions(idempotency, records);
    }

    @Test
    void identityInTheBodyIsIgnored() {
        RepairRecord record = givenRecord(RepairStatus.RECEIVED, null);

        // The body claims another user; the job goes to the caller anyway.
        service.updateStatus(Caller.technician(OTHER_TECHNICIAN), REPAIR_ID, KEY,
                status(UpdateRepairStatusCommand.StatusEnum.DIAGNOSING).updatedBy(TECHNICIAN));

        assertThat(record.getTechnicianId()).isEqualTo(OTHER_TECHNICIAN);
        assertThat(savedHistory().getUpdatedBy()).isEqualTo(OTHER_TECHNICIAN);
    }

    @Test
    void customerCannotDecideWithAnotherCustomersIdInTheBody() {
        givenRecord(RepairStatus.WAITING_FOR_CUSTOMER_APPROVAL, TECHNICIAN);

        assertError(() -> service.submitDecision(Caller.customer(OTHER_CUSTOMER_USER), REPAIR_ID, KEY,
                decision(CustomerDecisionCommand.DecisionEnum.APPROVE).customerId(CUSTOMER)), CodeEnum.FORBIDDEN);
    }

    @Test
    void customerWithoutASalesAccountOwnsNothing() {
        when(records.findById(REPAIR_ID)).thenReturn(Optional.of(newRecord(RepairStatus.DIAGNOSING, TECHNICIAN)));

        // user 42 happens to equal the customer_id, but customer_id is not a user_id
        assertError(() -> service.get(Caller.customer(CUSTOMER), REPAIR_ID), CodeEnum.FORBIDDEN);
    }

    @Test
    void customerReadsOnlyOwnHistory() {
        when(records.findById(REPAIR_ID)).thenReturn(Optional.of(newRecord(RepairStatus.DIAGNOSING, TECHNICIAN)));

        assertThat(service.history(Caller.customer(CUSTOMER_USER), REPAIR_ID)).isEmpty();
        assertThat(service.history(Caller.technician(OTHER_TECHNICIAN), REPAIR_ID)).isEmpty();
        assertError(() -> service.history(Caller.customer(OTHER_CUSTOMER_USER), REPAIR_ID), CodeEnum.FORBIDDEN);
    }

    @Test
    void customerCanCancelBeforePickup() {
        RepairRecord record = givenRecord(RepairStatus.RECEIVED, null);
        service.submitDecision(Caller.customer(CUSTOMER_USER), REPAIR_ID, KEY,
                decision(CustomerDecisionCommand.DecisionEnum.CANCEL));
        assertThat(record.getStatus()).isEqualTo(RepairStatus.CANCELLED);
        assertThat(savedHistory().getUpdatedBy()).isEqualTo(CUSTOMER);
    }

    @Test
    void cannotCancelAfterPickup() {
        givenRecord(RepairStatus.DIAGNOSING, TECHNICIAN);
        assertError(() -> service.submitDecision(Caller.customer(CUSTOMER_USER), REPAIR_ID, KEY,
                decision(CustomerDecisionCommand.DecisionEnum.CANCEL)), CodeEnum.INVALID_TRANSITION);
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

    private static UpdateRepairStatusCommand status(UpdateRepairStatusCommand.StatusEnum status) {
        return new UpdateRepairStatusCommand(REPAIR_ID, status);
    }

    private static RecordDiagnosisCommand diagnosis() {
        return new RecordDiagnosisCommand(REPAIR_ID, "Hỏng IC nguồn",
                RecordDiagnosisCommand.TypeEnum.REPAIR, new BigDecimal("1500000"));
    }

    private static CustomerDecisionCommand decision(CustomerDecisionCommand.DecisionEnum decision) {
        return new CustomerDecisionCommand(REPAIR_ID, decision);
    }

    private static void assertError(ThrowingCallable call, CodeEnum code) {
        assertThatThrownBy(call).isInstanceOfSatisfying(ApiException.class,
                e -> assertThat(e.result().getCode()).isEqualTo(code));
    }
}
