package com.retailcare.repair.repairrecord;

import com.retailcare.repair.api.RepairRecordsApi;
import com.retailcare.repair.api.model.CompleteRepairCommand;
import com.retailcare.repair.api.model.CustomerDecisionCommand;
import com.retailcare.repair.api.model.RecordDiagnosisCommand;
import com.retailcare.repair.api.model.RepairHistoryResult;
import com.retailcare.repair.api.model.RepairRecordDetailResult;
import com.retailcare.repair.api.model.RepairRecordResult;
import com.retailcare.repair.api.model.UpdateRepairStatusCommand;
import com.retailcare.repair.common.Caller;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * Mappings, validation and documentation come from RepairRecordsApi (generated from openapi-v1.yaml). The caller
 * comes from the X-RetailCare-* headers; customer_id on the query is deprecated and ignored.
 */
@RestController
@RequiredArgsConstructor
public class RepairRecordsController implements RepairRecordsApi {

    private final RepairRecordService service;

    @Override
    public ResponseEntity<RepairRecordResult> updateRepairStatus(Long userId, Integer roleId, Long repairId,
                                                                 UUID idempotencyKey, UpdateRepairStatusCommand command) {
        return ResponseEntity.ok(service.updateStatus(Caller.of(userId, roleId), repairId, idempotencyKey, command));
    }

    @Override
    public ResponseEntity<RepairRecordResult> recordDiagnosis(Long userId, Integer roleId, Long repairId,
                                                              UUID idempotencyKey, RecordDiagnosisCommand command) {
        return ResponseEntity.ok(service.recordDiagnosis(Caller.of(userId, roleId), repairId, idempotencyKey, command));
    }

    @Override
    public ResponseEntity<RepairRecordResult> completeRepair(Long userId, Integer roleId, Long repairId,
                                                             UUID idempotencyKey, CompleteRepairCommand command) {
        return ResponseEntity.ok(service.completeRepair(Caller.of(userId, roleId), repairId, idempotencyKey, command));
    }

    @Override
    public ResponseEntity<RepairRecordResult> submitCustomerDecision(Long userId, Integer roleId, Long repairId,
                                                                     UUID idempotencyKey, CustomerDecisionCommand command) {
        return ResponseEntity.ok(service.submitDecision(Caller.of(userId, roleId), repairId, idempotencyKey, command));
    }

    @Override
    public ResponseEntity<RepairRecordDetailResult> getRepairRecordById(Long userId, Integer roleId, Long repairId,
                                                                        Long customerId) {
        return ResponseEntity.ok(service.get(Caller.of(userId, roleId), repairId));
    }

    @Override
    public ResponseEntity<List<RepairHistoryResult>> getRepairHistory(Long userId, Integer roleId, Long repairId) {
        return ResponseEntity.ok(service.history(Caller.of(userId, roleId), repairId));
    }
}
