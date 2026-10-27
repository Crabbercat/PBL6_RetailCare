package com.retailcare.repair.idempotency;

import com.retailcare.repair.IntegrationTest;
import com.retailcare.repair.api.model.CreateServiceRequestCommand;
import com.retailcare.repair.api.model.RecordDiagnosisCommand;
import com.retailcare.repair.api.model.UpdateRepairStatusCommand;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** DetailedSpecification 6.4, against the real table and transactions. */
class IdempotencyIT extends IntegrationTest {

    @Autowired
    private IdempotencyService idempotency;

    @Test
    void repeatReturnsTheFirstResponseAndWritesNothing() throws Exception {
        UUID key = UUID.randomUUID();

        MockHttpServletResponse first = send(post(BASE + "/service-requests"), key, createCommand(1)).getResponse();
        MockHttpServletResponse repeat = send(post(BASE + "/service-requests"), key, createCommand(1)).getResponse();

        assertThat(repeat.getStatus()).isEqualTo(201).isEqualTo(first.getStatus());
        assertThat(repeat.getContentAsString()).isEqualTo(first.getContentAsString());
        assertThat(count("service_requests")).isEqualTo(1);
        assertThat(count("repair_history")).isEqualTo(1);
    }

    @Test
    void sameKeyWithOtherContentIsRejected() throws Exception {
        UUID key = UUID.randomUUID();
        send(post(BASE + "/service-requests"), key, createCommand(1));

        MvcResult result = send(post(BASE + "/service-requests"), key, createCommand(1).description("Mô tả khác"));

        assertThat(result.getResponse().getStatus()).isEqualTo(422);
        assertThat(result.getResponse().getContentAsString()).contains("IDEMPOTENCY_KEY_MISMATCH");
        assertThat(count("service_requests")).isEqualTo(1);
    }

    @Test
    void keyIsScopedToTheUser() throws Exception {
        UUID key = UUID.randomUUID();
        send(post(BASE + "/service-requests"), key, createCommand(1));

        MvcResult otherUser = send(post(BASE + "/service-requests"), key, createCommand(1).createdBy(8L));

        assertThat(otherUser.getResponse().getStatus()).isEqualTo(201);
        assertThat(count("service_requests")).isEqualTo(2);
    }

    @Test
    void failedCommandDoesNotKeepTheKeySoTheClientCanRetry() throws Exception {
        long repairId = createRequest(1).getItems().getFirst().getRepairId();
        UUID key = UUID.randomUUID();
        RecordDiagnosisCommand diagnosis = new RecordDiagnosisCommand(repairId, TECHNICIAN, "Hỏng IC nguồn",
                RecordDiagnosisCommand.TypeEnum.REPAIR, new BigDecimal("1500000"));

        // No technician has taken the record yet: the diagnosis is rejected (403) and its key rolled back
        assertThat(send(put(BASE + "/repair-records/" + repairId + "/diagnosis"), key, diagnosis).getResponse().getStatus())
                .isEqualTo(403);
        assertThat(count("repair_service_idempotency_keys")).isEqualTo(1); // only the key of the create

        send(patch(BASE + "/repair-records/" + repairId + "/status"),
                new UpdateRepairStatusCommand(repairId, TECHNICIAN, UpdateRepairStatusCommand.StatusEnum.DIAGNOSING));
        assertThat(send(put(BASE + "/repair-records/" + repairId + "/diagnosis"), key, diagnosis).getResponse().getStatus())
                .isEqualTo(200);
    }

    @Test
    void concurrentRepeatsRunOnce() throws Exception {
        UUID key = UUID.randomUUID();
        CreateServiceRequestCommand command = createCommand(1);

        List<MockHttpServletResponse> responses = concurrently(List.of(
                () -> send(post(BASE + "/service-requests"), key, command).getResponse(),
                () -> send(post(BASE + "/service-requests"), key, command).getResponse()));

        assertThat(responses).extracting(MockHttpServletResponse::getStatus).containsOnly(201);
        assertThat(responses.get(0).getContentAsString()).isEqualTo(responses.get(1).getContentAsString());
        assertThat(count("service_requests")).isEqualTo(1);
    }

    @Test
    void keysOlderThan24HoursAreDeleted() {
        String insert = "INSERT INTO repair_service_idempotency_keys (idempotency_key, user_id, request_hash, status_code, "
                + "response_body, created_at) VALUES (?, 7, repeat('0', 64), 200, '{}', now() - CAST(? AS interval))";
        jdbc.update(insert, UUID.randomUUID(), "25 hours");
        jdbc.update(insert, UUID.randomUUID(), "23 hours");

        idempotency.deleteExpired();

        assertThat(count("repair_service_idempotency_keys")).isEqualTo(1);
    }
}
