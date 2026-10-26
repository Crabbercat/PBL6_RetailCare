package com.retailcare.repair.repairrecord;

import com.retailcare.repair.IntegrationTest;
import com.retailcare.repair.api.model.UpdateRepairStatusCommand;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;

/** Persistence behaviour that only a real PostgreSQL shows: cascading inserts and row locking. */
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
        assertThat(jdbc.queryForList("SELECT status FROM repair_history WHERE repair_id = ? ORDER BY history_id",
                String.class, repairId)).containsExactly("RECEIVED", "DIAGNOSING");
    }

    private int takeJob(long repairId) throws Exception {
        return send(patch(BASE + "/repair-records/" + repairId + "/status"), new UpdateRepairStatusCommand(UUID.randomUUID(),
                repairId, TECHNICIAN, UpdateRepairStatusCommand.StatusEnum.DIAGNOSING)).getResponse().getStatus();
    }
}
