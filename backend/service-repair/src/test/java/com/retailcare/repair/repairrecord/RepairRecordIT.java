package com.retailcare.repair.repairrecord;

import com.retailcare.repair.IntegrationTest;
import com.retailcare.repair.api.model.CompleteRepairCommand;
import com.retailcare.repair.api.model.CustomerDecisionCommand;
import com.retailcare.repair.api.model.RecordDiagnosisCommand;
import com.retailcare.repair.api.model.UpdateRepairStatusCommand;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** Persistence behaviour that only a real PostgreSQL shows: cascading inserts, row locking and rollback. */
class RepairRecordIT extends IntegrationTest {

    @Test
    void createWritesTheRequestItemsRecordsAndHistoryTogether() throws Exception {
        createRequest(2);

        assertThat(count("service_requests")).isEqualTo(1);
        assertThat(count("service_request_items")).isEqualTo(2);
        assertThat(jdbc.queryForList("SELECT status FROM repair_records WHERE technician_id IS NULL", String.class))
                .containsExactly("RECEIVED", "RECEIVED");
        assertThat(jdbc.queryForList("SELECT updated_by FROM repair_history WHERE status = 'RECEIVED'", Long.class))
                .containsExactly(TECHNICIAN, TECHNICIAN);
    }

    @Test
    void concurrentChangesOfOneRecordApplyOnce() throws Exception {
        long repairId = createRequest(1).getItems().getFirst().getRepairId();

        // Different keys, so idempotency does not apply: the row lock makes the second request see DIAGNOSING.
        List<Integer> statuses = concurrently(List.of(() -> takeJob(repairId), () -> takeJob(repairId)));

        assertThat(statuses).containsExactlyInAnyOrder(200, 409);
        assertThat(history(repairId)).containsExactly("RECEIVED", "DIAGNOSING");
    }

    @Test
    void failedDatabaseWriteRollsBackTheWholeCommand() throws Exception {
        long repairId = createRequest(1).getItems().getFirst().getRepairId();
        takeJob(repairId);
        int keys = count("repair_service_idempotency_keys");

        // The cost passes validation (>= 0) but overflows NUMERIC(15,2), so PostgreSQL rejects the command's writes.
        int status = send(put(BASE + "/repair-records/" + repairId + "/diagnosis"), new RecordDiagnosisCommand(repairId,
                "Hỏng IC nguồn", RecordDiagnosisCommand.TypeEnum.REPAIR, new BigDecimal("100000000000000")))
                .getResponse().getStatus();

        assertThat(status).isEqualTo(500);
        assertThat(jdbc.queryForObject("SELECT status FROM repair_records WHERE repair_id = ?", String.class, repairId))
                .isEqualTo("DIAGNOSING");
        assertThat(history(repairId)).containsExactly("RECEIVED", "DIAGNOSING");
        assertThat(count("repair_service_idempotency_keys")).isEqualTo(keys);
    }

    @Test
    void customerCannotReadAnotherCustomersRepairRecord() throws Exception {
        long repairId = createRequest(1).getItems().getFirst().getRepairId();

        // customer_id on the query is ignored: ownership comes from the caller's identity
        assertThat(read(BASE + "/repair-records/" + repairId + "?customer_id=" + CUSTOMER, OTHER_CUSTOMER_USER, CUSTOMER_ROLE)).isEqualTo(403);
        assertThat(read(BASE + "/repair-records/" + repairId, CUSTOMER_USER, CUSTOMER_ROLE)).isEqualTo(200);
    }

    @Test
    void approvedRepairCompletesAndPersistsTheFullHistory() throws Exception {
        long repairId = createRequest(1).getItems().getFirst().getRepairId();

        assertThat(takeJob(repairId)).isEqualTo(200);
        assertThat(send(put(BASE + "/repair-records/" + repairId + "/diagnosis"), new RecordDiagnosisCommand(
                repairId, "Nguồn lỗi", RecordDiagnosisCommand.TypeEnum.REPAIR, new BigDecimal("1500000")))
                .getResponse().getStatus()).isEqualTo(200);
        assertThat(sendAsCustomer(post(BASE + "/repair-records/" + repairId + "/decision"), new CustomerDecisionCommand(
                repairId, CustomerDecisionCommand.DecisionEnum.APPROVE)).getResponse().getStatus()).isEqualTo(200);
        assertThat(send(put(BASE + "/repair-records/" + repairId + "/completion"), new CompleteRepairCommand(
                repairId, "Đã hoàn tất sửa chữa")).getResponse().getStatus()).isEqualTo(200);
        assertThat(history(repairId)).containsExactly("RECEIVED", "DIAGNOSING", "WAITING_FOR_CUSTOMER_APPROVAL", "REPAIRING", "COMPLETED");
    }

    private int takeJob(long repairId) throws Exception {
        return send(patch(BASE + "/repair-records/" + repairId + "/status"),
                new UpdateRepairStatusCommand(repairId, UpdateRepairStatusCommand.StatusEnum.DIAGNOSING))
                .getResponse().getStatus();
    }

    private List<String> history(long repairId) {
        return jdbc.queryForList("SELECT status FROM repair_history WHERE repair_id = ? ORDER BY history_id",
                String.class, repairId);
    }
}
