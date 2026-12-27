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
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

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

    private final RepairRecordRepository records;
    private final RepairHistoryRepository histories;
    private final RepairRecordMapper mapper;
    private final IdempotencyService idempotency;
    private final CustomerAccounts customers;
    private final RepairNotificationPublisher notifications;

    @Autowired
    public RepairRecordService(RepairRecordRepository records, RepairHistoryRepository histories,
                               RepairRecordMapper mapper, IdempotencyService idempotency,
                               CustomerAccounts customers, RepairNotificationPublisher notifications) {
        this.records = records;
        this.histories = histories;
        this.mapper = mapper;
        this.idempotency = idempotency;
        this.customers = customers;
        this.notifications = notifications;
    }

    /** Constructor for isolated unit tests: no notifications. */
    public RepairRecordService(RepairRecordRepository records, RepairHistoryRepository histories,
                               RepairRecordMapper mapper, IdempotencyService idempotency, CustomerAccounts customers) {
        this(records, histories, mapper, idempotency, customers, null);
    }

    /** UC-04: RECEIVED -> DIAGNOSING (takes the job), DIAGNOSING / REPAIRING -> UNREPAIRABLE, ... -> RETURNED. */
    @Transactional
    public RepairRecordResult updateStatus(Caller caller, Long repairId, UUID idempotencyKey, UpdateRepairStatusCommand command) {
        caller.requireTechnician();
        long userId = caller.userId();
        return execute(repairId, command.getRepairId(), idempotencyKey, userId, command, () -> {
            RepairStatus to = RepairStatus.valueOf(command.getStatus().name());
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

    /** Checked on the locked record, applies {@code changes}, sets the status and appends a history row. */
    private RepairRecordResult transition(RepairRecord record, RepairStatus to, Long updatedBy, String note,
                                          Consumer<RepairRecord> changes) {
        RepairStatus from = record.getStatus();
        if (!from.canMoveTo(to)) {
            throw ApiException.invalidTransition(from, to);
        }
        changes.accept(record);
        record.setStatus(to);
        RepairHistory history = histories.save(new RepairHistory(record, to, updatedBy, note));
        if (notifications != null) {
            notifications.publish(record.getCustomerId(), record.getRepairId(), to.name());
        }
        log.info("repair_id={} {} -> {} by user_id={}", record.getRepairId(), from, to, updatedBy);
        return mapper.toResult(record, history);
    }

    private static void requireTechnician(RepairRecord record, Long userId) {
        if (!userId.equals(record.getTechnicianId())) {
            throw ApiException.forbidden("Không phải kỹ thuật viên được giao phiếu sửa chữa này");
        }
    }
}
