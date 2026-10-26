package com.retailcare.repair;

import com.retailcare.repair.api.model.CompleteRepairCommand;
import com.retailcare.repair.api.model.CustomerDecisionCommand;
import com.retailcare.repair.api.model.RecordDiagnosisCommand;
import com.retailcare.repair.api.model.ServiceRequestItemResult;
import com.retailcare.repair.api.model.UpdateRepairStatusCommand;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * Calls every endpoint at least once, so that IntegrationTest checks all of them against openapi-v1.yaml. Business
 * rules are covered by the unit tests and the Postman collection.
 */
class ApiContractIT extends IntegrationTest {

    @Test
    void everyEndpointAnswersAsTheContractDescribes() throws Exception {
        List<Long> repairIds = createRequest(2).getItems().stream().map(ServiceRequestItemResult::getRepairId).toList();
        long approved = repairIds.get(0);
        long rejected = repairIds.get(1);

        for (long repairId : repairIds) {
            assertThat(status(repairId, UpdateRepairStatusCommand.StatusEnum.DIAGNOSING)).isEqualTo(200);
            assertThat(call(put(records(repairId) + "/diagnosis"), new RecordDiagnosisCommand(UUID.randomUUID(), repairId,
                    TECHNICIAN, "Hỏng IC nguồn", RecordDiagnosisCommand.TypeEnum.REPAIR, new BigDecimal("1500000")))).isEqualTo(200);
        }
        assertThat(decide(approved, CustomerDecisionCommand.DecisionEnum.APPROVE)).isEqualTo(200);
        assertThat(decide(rejected, CustomerDecisionCommand.DecisionEnum.REJECT)).isEqualTo(200);
        assertThat(call(put(records(approved) + "/completion"),
                new CompleteRepairCommand(UUID.randomUUID(), approved, TECHNICIAN, "Đã thay IC nguồn"))).isEqualTo(200);
        assertThat(call(put(records(rejected) + "/completion"),
                new CompleteRepairCommand(UUID.randomUUID(), rejected, TECHNICIAN, "Đã thay IC nguồn"))).isEqualTo(409);
        assertThat(status(approved, UpdateRepairStatusCommand.StatusEnum.RETURNED)).isEqualTo(200);

        assertThat(read(BASE + "/service-requests")).isEqualTo(200);
        assertThat(read(BASE + "/service-requests?customer_id=" + CUSTOMER)).isEqualTo(200);
        assertThat(read(BASE + "/service-requests/1?customer_id=43")).isEqualTo(403);
        assertThat(read(records(approved) + "?customer_id=" + CUSTOMER)).isEqualTo(200);
        assertThat(read(records(approved) + "/history")).isEqualTo(200);
        assertThat(read(records(999_999L) + "/history")).isEqualTo(404);
    }

    @Test
    void swaggerUiShowsTheContractFile() throws Exception {
        assertThat(read("/swagger-ui/index.html")).isEqualTo(200);
        assertThat(mvc.perform(get("/v3/api-docs/swagger-config")).andReturn().getResponse().getContentAsString())
                .contains("\"url\":\"/v1/openapi-v1.yaml\"");
        assertThat(mvc.perform(get("/v1/openapi-v1.yaml")).andReturn().getResponse().getContentAsString())
                .contains("title: Repair Service API");
        assertThat(read("/v1/components/schemas/results/ErrorResult.yaml")).isEqualTo(200);
    }

    private static String records(long repairId) {
        return BASE + "/repair-records/" + repairId;
    }

    private int status(long repairId, UpdateRepairStatusCommand.StatusEnum status) throws Exception {
        return call(patch(records(repairId) + "/status"),
                new UpdateRepairStatusCommand(UUID.randomUUID(), repairId, TECHNICIAN, status));
    }

    private int decide(long repairId, CustomerDecisionCommand.DecisionEnum decision) throws Exception {
        return call(post(records(repairId) + "/decision"),
                new CustomerDecisionCommand(UUID.randomUUID(), repairId, CUSTOMER, decision));
    }

    private int call(MockHttpServletRequestBuilder request, Object body) throws Exception {
        return send(request, body).getResponse().getStatus();
    }

    private int read(String uri) throws Exception {
        return mvc.perform(get(uri)).andReturn().getResponse().getStatus();
    }
}
