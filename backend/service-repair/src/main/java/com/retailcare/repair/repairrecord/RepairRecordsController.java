package com.retailcare.repair.repairrecord;

import com.retailcare.repair.api.RepairRecordsApi;
import com.retailcare.repair.api.model.CompleteRepairCommand;
import com.retailcare.repair.api.model.CustomerDecisionCommand;
import com.retailcare.repair.api.model.RecordDiagnosisCommand;
import com.retailcare.repair.api.model.RepairHistoryResult;
import com.retailcare.repair.api.model.RepairRecordDetailResult;
import com.retailcare.repair.api.model.RepairRecordResult;
import com.retailcare.repair.api.model.UpdateRepairStatusCommand;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** Mappings, validation and documentation come from RepairRecordsApi (generated from openapi-v1.yaml). */
@RestController
@RequiredArgsConstructor
public class RepairRecordsController implements RepairRecordsApi {

    private final RepairRecordService service;

    @Override
    public ResponseEntity<RepairRecordResult> updateRepairStatus(Long repairId, UUID idempotencyKey,
                                                                 UpdateRepairStatusCommand command) {
        return ResponseEntity.ok(service.updateStatus(repairId, idempotencyKey, command));
    }

    @Override
    public ResponseEntity<RepairRecordResult> recordDiagnosis(Long repairId, UUID idempotencyKey,
                                                              RecordDiagnosisCommand command) {
        return ResponseEntity.ok(service.recordDiagnosis(repairId, idempotencyKey, command));
    }

    @Override
    public ResponseEntity<RepairRecordResult> completeRepair(Long repairId, UUID idempotencyKey,
                                                             CompleteRepairCommand command) {
        return ResponseEntity.ok(service.completeRepair(repairId, idempotencyKey, command));
    }

    @Override
    public ResponseEntity<RepairRecordResult> submitCustomerDecision(Long repairId, UUID idempotencyKey,
                                                                     CustomerDecisionCommand command) {
        return ResponseEntity.ok(service.submitDecision(repairId, idempotencyKey, command));
    }

    @Override
    public ResponseEntity<RepairRecordDetailResult> getRepairRecordById(Long repairId, Long customerId) {
        return ResponseEntity.ok(service.get(repairId, customerId));
    }

    @Override
    public ResponseEntity<List<RepairHistoryResult>> getRepairHistory(Long repairId) {
        return ResponseEntity.ok(service.history(repairId));
    }
}
