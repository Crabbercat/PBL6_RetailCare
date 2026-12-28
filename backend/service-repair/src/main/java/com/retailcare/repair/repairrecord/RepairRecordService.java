package com.retailcare.repair.repairrecord;

import com.retailcare.repair.api.model.CompleteRepairCommand;
import com.retailcare.repair.api.model.CustomerDecisionCommand;
import com.retailcare.repair.api.model.RecordDiagnosisCommand;
import com.retailcare.repair.api.model.RepairHistoryResult;
import com.retailcare.repair.api.model.RepairRecordDetailResult;
import com.retailcare.repair.api.model.RepairRecordResult;
import com.retailcare.repair.api.model.UpdateRepairStatusCommand;
import com.retailcare.repair.common.ApiException;
import com.retailcare.repair.common.Caller;
import com.retailcare.repair.common.CustomerAccounts;
import com.retailcare.repair.idempotency.IdempotencyService;
import com.retailcare.repair.notification.RepairNotificationPublisher;
import com.retailcare.repair.payment.RepairPayment;
import com.retailcare.repair.payment.RepairPaymentRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.function.Supplier;

/**
 * Status changes of DetailedSpecification 5.7-5.10. Each command is checked in the order of the specification and
 * stops at the first failure: 422 (body), 404 (record), 403 (technician / owner), 409 (transition). The role of the
 * caller is checked first, as part of authentication (5.5). The acting user is always the caller, never the body.
 */
@Slf4j
@Service
@Transactional(readOnly = true)
public class RepairRecordService {

    private static final String NOT_FOUND = "Không tìm thấy phiếu sửa chữa";
    private static final String NOT_OWNER = "Khách hàng không sở hữu yêu cầu sửa chữa này";
    private static final String HANDOVER_NOTE = "Kỹ thuật viên đã xác nhận bàn giao máy, chờ khách hàng xác nhận";
    private static final String AUTO_RETURN_NOTE = "Hệ thống tự động xác nhận đã nhận máy sau 24 giờ";
    private static final List<RepairStatus> RETURNABLE_STATUSES = List.of(
            RepairStatus.COMPLETED, RepairStatus.CANCELLED, RepairStatus.UNREPAIRABLE);

    private final RepairRecordRepository records;
    private final RepairHistoryRepository histories;
    private final RepairRecordMapper mapper;
    private final IdempotencyService idempotency;
    private final CustomerAccounts customers;
    private final RepairNotificationPublisher notifications;
    private final RepairPaymentRepository payments;

    @Autowired
    public RepairRecordService(RepairRecordRepository records, RepairHistoryRepository histories,
                               RepairRecordMapper mapper, IdempotencyService idempotency,
                               CustomerAccounts customers, RepairNotificationPublisher notifications,
                               RepairPaymentRepository payments) {
        this.records = records;
        this.histories = histories;
        this.mapper = mapper;
        this.idempotency = idempotency;
        this.customers = customers;
        this.notifications = notifications;
        this.payments = payments;
    }

    /** Constructor for isolated unit tests: no notifications or payments. */
    public RepairRecordService(RepairRecordRepository records, RepairHistoryRepository histories,
                               RepairRecordMapper mapper, IdempotencyService idempotency, CustomerAccounts customers) {
        this(records, histories, mapper, idempotency, customers, null, null);
    }

    /** Constructor for isolated unit tests that verify payment checks on RETURNED. */
    public RepairRecordService(RepairRecordRepository records, RepairHistoryRepository histories,
                               RepairRecordMapper mapper, IdempotencyService idempotency,
                               CustomerAccounts customers, RepairPaymentRepository payments) {
        this(records, histories, mapper, idempotency, customers, null, payments);
    }

    /**
     * UC-04: RECEIVED -> DIAGNOSING (Technician takes the job), DIAGNOSING / REPAIRING -> UNREPAIRABLE (Technician).
     * For RETURNED (two-party non-repudiation):
     * 1. Assigned Technician confirms handover first -> records {@code handedOverAt}, notifies Customer, status stays
     *    COMPLETED/CANCELLED/UNREPAIRABLE.
     * 2. Owning Customer confirms receipt afterwards -> transitions status to RETURNED (or auto-confirms after 24h).
     */
    @Transactional
    public RepairRecordResult updateStatus(Caller caller, Long repairId, UUID idempotencyKey, UpdateRepairStatusCommand command) {
        RepairStatus to = RepairStatus.valueOf(command.getStatus().name());
        if (to == RepairStatus.RETURNED) {
            long userId = caller.userId();
            return execute(repairId, command.getRepairId(), idempotencyKey, userId, command, () -> {
                RepairRecord record = lock(repairId);
                if (!caller.isCustomer()) {
                    requireTechnician(record, userId);
                    if (!record.getStatus().canMoveTo(RepairStatus.RETURNED)) {
                        throw ApiException.invalidTransition(record.getStatus(), RepairStatus.RETURNED);
                    }
                    if (record.getStatus() == RepairStatus.COMPLETED && !isPaidInFull(record)) {
                        throw ApiException.validation("Vui lòng hoàn tất thanh toán trước khi xác nhận bàn giao máy", "payment");
                    }
                    if (record.getHandedOverAt() == null) {
                        record.setHandedOverAt(OffsetDateTime.now());
                    }
                    String note = StringUtils.hasText(command.getNote()) ? command.getNote() : HANDOVER_NOTE;
                    RepairHistory history = histories.save(new RepairHistory(record, record.getStatus(), userId, note));
                    if (notifications != null) {
                        notifications.publish(resolveCustomerUserId(record.getCustomerId()), record.getRepairId(), "HANDOVER_PENDING_CUSTOMER");
                    }
                    log.info("repair_id={} technician handover confirmed by user_id={}, awaiting customer", record.getRepairId(), userId);
                    return mapper.toResult(record, history);
                }
                caller.requireOwnerOf(record.getCustomerId(), customers, NOT_OWNER);
                if (!record.getStatus().canMoveTo(RepairStatus.RETURNED)) {
                    throw ApiException.invalidTransition(record.getStatus(), RepairStatus.RETURNED);
                }
                if (record.getHandedOverAt() == null) {
                    throw ApiException.validation(
                            "Kỹ thuật viên chưa xác nhận bàn giao máy. Vui lòng chờ kỹ thuật viên xác nhận bàn giao trước.",
                            "handed_over_at");
                }
                if (record.getStatus() == RepairStatus.COMPLETED && !isPaidInFull(record)) {
                    throw ApiException.validation("Vui lòng thanh toán đủ chi phí trước khi xác nhận đã nhận máy", "payment");
                }
                return transition(record, RepairStatus.RETURNED, userId, command.getNote(), r -> { });
            });
        }
        caller.requireTechnician();
        long userId = caller.userId();
        return execute(repairId, command.getRepairId(), idempotencyKey, userId, command, () -> {
            if (to == RepairStatus.UNREPAIRABLE && !StringUtils.hasText(command.getNote())) {
                throw ApiException.validation("note là bắt buộc khi chuyển sang UNREPAIRABLE", "note");
            }
            RepairRecord record = lock(repairId);
            boolean takesJob = record.getStatus() == RepairStatus.RECEIVED && to == RepairStatus.DIAGNOSING;
            if (!takesJob) {
                requireTechnician(record, userId);
            }
            return transition(record, to, userId, command.getNote(), r -> {
                if (takesJob) {
                    r.setTechnicianId(userId);
                }
            });
        });
    }

    /** Auto-confirms technician-handed-over repairs that remain unconfirmed by the customer past {@code after}. */
    @Transactional
    public int autoConfirmOverdueReturns(Duration after) {
        OffsetDateTime cutoff = OffsetDateTime.now().minus(after);
        List<RepairRecord> candidates = records.findByStatusInAndHandedOverAtBefore(RETURNABLE_STATUSES, cutoff);
        int confirmed = 0;
        for (RepairRecord candidate : candidates) {
            RepairRecord locked = records.findLockedByRepairId(candidate.getRepairId()).orElse(null);
            if (locked == null || !RETURNABLE_STATUSES.contains(locked.getStatus()) || locked.getHandedOverAt() == null) {
                continue;
            }
            if (locked.getStatus() == RepairStatus.COMPLETED && !isPaidInFull(locked)) {
                continue;
            }
            transition(locked, RepairStatus.RETURNED, 0L, AUTO_RETURN_NOTE, r -> { }, "AUTO_RETURNED");
            confirmed++;
        }
        return confirmed;
    }

    /** UC-03: DIAGNOSING -> WAITING_FOR_CUSTOMER_APPROVAL with diagnosis, type and cost. */
    @Transactional
    public RepairRecordResult recordDiagnosis(Caller caller, Long repairId, UUID idempotencyKey, RecordDiagnosisCommand command) {
        caller.requireTechnician();
        long userId = caller.userId();
        return execute(repairId, command.getRepairId(), idempotencyKey, userId, command, () -> {
            RepairRecord record = lock(repairId);
            requireTechnician(record, userId);
            return transition(record, RepairStatus.WAITING_FOR_CUSTOMER_APPROVAL, userId, null, r -> {
                r.setDiagnosis(command.getDiagnosis());
                r.setType(RepairType.valueOf(command.getType().name()));
                r.setCost(command.getCost());
            });
        });
    }

    /** UC-05: REPAIRING -> COMPLETED with the repair result. */
    @Transactional
    public RepairRecordResult completeRepair(Caller caller, Long repairId, UUID idempotencyKey, CompleteRepairCommand command) {
        caller.requireTechnician();
        long userId = caller.userId();
        return execute(repairId, command.getRepairId(), idempotencyKey, userId, command, () -> {
            RepairRecord record = lock(repairId);
            requireTechnician(record, userId);
            return transition(record, RepairStatus.COMPLETED, userId, null, r -> {
                r.setRepairResult(command.getRepairResult());
                r.setCompletedAt(OffsetDateTime.now());
            });
        });
    }

    /** UC-09: WAITING_FOR_CUSTOMER_APPROVAL -> REPAIRING (APPROVE) or CANCELLED (REJECT), by the owning customer. */
    @Transactional
    public RepairRecordResult submitDecision(Caller caller, Long repairId, UUID idempotencyKey, CustomerDecisionCommand command) {
        caller.requireCustomer();
        return execute(repairId, command.getRepairId(), idempotencyKey, caller.userId(), command, () -> {
            RepairStatus to = command.getDecision() == CustomerDecisionCommand.DecisionEnum.APPROVE
                    ? RepairStatus.REPAIRING : RepairStatus.CANCELLED;
            RepairRecord record = lock(repairId);
            caller.requireOwnerOf(record.getCustomerId(), customers, NOT_OWNER);
            boolean cancel = command.getDecision() == CustomerDecisionCommand.DecisionEnum.CANCEL;
            if (cancel ? record.getStatus() != RepairStatus.RECEIVED || record.getTechnicianId() != null
                       : record.getStatus() != RepairStatus.WAITING_FOR_CUSTOMER_APPROVAL) {
                throw ApiException.invalidTransition(record.getStatus(), to);
            }
            // [RS] 5.10: the history row of a decision carries the customer_id
            return transition(record, to, record.getCustomerId(), command.getNote(), r -> { });
        });
    }

    /** UC-07, UC-08. A Customer must own the request. */
    public RepairRecordDetailResult get(Caller caller, Long repairId) {
        RepairRecord record = records.findById(repairId).orElseThrow(() -> ApiException.notFound(NOT_FOUND));
        caller.requireOwnerOf(record.getCustomerId(), customers, NOT_OWNER);
        return mapper.toDetail(record);
    }

    /** UC-06: status changes in chronological order. A Customer must own the request. */
    public List<RepairHistoryResult> history(Caller caller, Long repairId) {
        RepairRecord record = records.findById(repairId).orElseThrow(() -> ApiException.notFound(NOT_FOUND));
        caller.requireOwnerOf(record.getCustomerId(), customers, NOT_OWNER);
        return mapper.toResults(histories.findByRepairRecordRepairIdOrderByCreatedAtAscHistoryIdAsc(repairId));
    }

    private boolean isPaidInFull(RepairRecord record) {
        BigDecimal cost = record.getCost();
        if (cost == null || cost.compareTo(BigDecimal.ZERO) <= 0) {
            return true;
        }
        if (payments == null) {
            return true;
        }
        BigDecimal paid = payments.findByRepairRecordRepairIdOrderByCreatedAtAsc(record.getRepairId()).stream()
                .filter(payment -> payment.getStatus() == RepairPayment.Status.SUCCESS)
                .map(RepairPayment::getAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        return paid.compareTo(cost) >= 0;
    }

    private RepairRecordResult execute(Long repairId, Long commandRepairId, UUID key, Long userId, Object command,
                                       Supplier<RepairRecordResult> action) {
        if (!repairId.equals(commandRepairId)) {
            throw ApiException.validation("repair_id trong body khác repair_id trên đường dẫn", "repair_id");
        }
        return idempotency.execute(key, userId, command, HttpStatus.OK, RepairRecordResult.class, action);
    }

    private RepairRecord lock(Long repairId) {
        return records.findLockedByRepairId(repairId).orElseThrow(() -> ApiException.notFound(NOT_FOUND));
    }

    private RepairRecordResult transition(RepairRecord record, RepairStatus to, Long updatedBy, String note,
                                          Consumer<RepairRecord> changes) {
        return transition(record, to, updatedBy, note, changes, to.name());
    }

    /** Checked on the locked record, applies {@code changes}, sets the status and appends a history row. */
    private RepairRecordResult transition(RepairRecord record, RepairStatus to, Long updatedBy, String note,
                                          Consumer<RepairRecord> changes, String notificationEvent) {
        RepairStatus from = record.getStatus();
        if (!from.canMoveTo(to)) {
            throw ApiException.invalidTransition(from, to);
        }
        changes.accept(record);
        record.setStatus(to);
        RepairHistory history = histories.save(new RepairHistory(record, to, updatedBy, note));
        if (notifications != null) {
            Long recipient = resolveCustomerUserId(record.getCustomerId());
            notifications.publish(recipient, record.getRepairId(), notificationEvent);
        }
        log.info("repair_id={} {} -> {} by user_id={}", record.getRepairId(), from, to, updatedBy);
        return mapper.toResult(record, history);
    }

    private Long resolveCustomerUserId(Long customerId) {
        if (customerId == null) return null;
        try {
            Long userId = customers.userIdOf(customerId);
            return userId != null ? userId : customerId;
        } catch (RuntimeException ignored) {
            return customerId;
        }
    }

    private static void requireTechnician(RepairRecord record, Long userId) {
        if (!userId.equals(record.getTechnicianId())) {
            throw ApiException.forbidden("Không phải kỹ thuật viên được giao phiếu sửa chữa này");
        }
    }
}
