package com.retailcare.repair.common;

import com.retailcare.repair.api.model.RepairRecordDetailResult;
import com.retailcare.repair.api.model.ServiceRequestResult;
import com.retailcare.repair.repairrecord.RepairRecordService;
import com.retailcare.repair.servicerequest.ServiceRequestService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import static org.hamcrest.Matchers.allOf;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.hasKey;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * HTTP layer of both controllers with the services mocked: routing, validation, identity headers, JSON and ErrorResult
 * rendering.
 */
@WebMvcTest
@ActiveProfiles("test")
class WebLayerTest {

    private static final String BASE = "/api/repair-service/v1";
    private static final Caller TECHNICIAN = Caller.technician(7L);
    private static final String CREATE_BODY = """
            {"created_by": 7, "customer_id": 42, "description": "Máy không lên nguồn",
             "items": [{"unit_id": 9000, "serial_number": "SN-9000", "variant_id": 1503, "condition": "Vỏ trầy"}]}""";

    @Autowired
    private MockMvc mvc;
    @MockBean
    private ServiceRequestService serviceRequests;
    @MockBean
    private RepairRecordService repairRecords;

    @Test
    void createReturns201WithLocation() throws Exception {
        when(serviceRequests.create(eq(TECHNICIAN), any(), any())).thenReturn(new ServiceRequestResult().requestId(1001L));

        send(post(BASE + "/service-requests"), CREATE_BODY)
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", BASE + "/service-requests/1001"))
                .andExpect(jsonPath("$.request_id").value(1001));
    }

    @Test
    void nullFieldsAreWrittenAsNull() throws Exception {
        when(repairRecords.get(TECHNICIAN, 9001L)).thenReturn(new RepairRecordDetailResult().repairId(9001L));

        mvc.perform(asTechnician(get(BASE + "/repair-records/9001")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", allOf(hasKey("technician_id"), hasKey("diagnosis"), hasKey("type"),
                        hasKey("cost"), hasKey("repair_result"), hasKey("completed_at"))));
    }

    @Test
    void missingFieldsAre422WithTheirJsonNames() throws Exception {
        send(post(BASE + "/service-requests"), """
                {"created_by": 7, "customer_id": 42, "items": [{"condition": "Vỏ trầy"}]}""")
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.details", containsInAnyOrder("description", "items[0].variant_id")));
    }

    @Test
    void missingIdempotencyKeyIs422() throws Exception {
        mvc.perform(asTechnician(post(BASE + "/service-requests")).contentType(MediaType.APPLICATION_JSON).content(CREATE_BODY))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.details[0]").value("Idempotency-Key"));
    }

    @Test
    void unknownEnumValueIs422() throws Exception {
        send(patch(BASE + "/repair-records/9001/status"), """
                {"repair_id": 9001, "updated_by": 7, "status": "REPAIRING"}""")
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.details[0]").value("status"));
    }

    @Test
    void malformedJsonIs422() throws Exception {
        send(post(BASE + "/service-requests"), "{")
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @Test
    void nonNumericIdIs422() throws Exception {
        mvc.perform(asTechnician(get(BASE + "/repair-records/abc")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.details[0]").value("repair_id"));
    }

    @Test
    void businessErrorKeepsItsStatusCodeAndMessage() throws Exception {
        when(repairRecords.history(TECHNICIAN, 9001L)).thenThrow(ApiException.notFound("Không tìm thấy phiếu sửa chữa"));

        mvc.perform(asTechnician(get(BASE + "/repair-records/9001/history")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("Không tìm thấy phiếu sửa chữa"));
    }

    @Test
    void unexpectedErrorIs500WithoutInternals() throws Exception {
        when(repairRecords.history(TECHNICIAN, 9001L)).thenThrow(new IllegalStateException("connection refused"));

        mvc.perform(asTechnician(get(BASE + "/repair-records/9001/history")))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.code").value("INTERNAL_ERROR"))
                .andExpect(jsonPath("$.message").value("Lỗi hệ thống"));
    }

    @Test
    void unknownPathIs404() throws Exception {
        mvc.perform(asTechnician(get(BASE + "/unknown")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    private ResultActions send(MockHttpServletRequestBuilder request, String body) throws Exception {
        return mvc.perform(asTechnician(request).header("Idempotency-Key", "3f6c2a4e-8b1d-4c7e-9a0f-2d5b6e7c8a91")
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    @Test
    void missingIdentityHeadersAre401() throws Exception {
        mvc.perform(get(BASE + "/repair-records/9001").header(Caller.ROLE_ID_HEADER, 3))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
                .andExpect(jsonPath("$.details[0]").value(Caller.USER_ID_HEADER));
        verifyNoInteractions(repairRecords);
    }

    @Test
    void nonNumericIdentityHeaderIs401() throws Exception {
        mvc.perform(get(BASE + "/repair-records/9001").header(Caller.USER_ID_HEADER, "abc").header(Caller.ROLE_ID_HEADER, 3))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    void unknownRoleIs403() throws Exception {
        mvc.perform(get(BASE + "/repair-records/9001").header(Caller.USER_ID_HEADER, 7).header(Caller.ROLE_ID_HEADER, 9))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        verifyNoInteractions(repairRecords);
    }

    @Test
    void customerRoleReachesTheServiceAsCustomer() throws Exception {
        when(repairRecords.get(Caller.customer(42L), 9001L)).thenReturn(new RepairRecordDetailResult().repairId(9001L));

        mvc.perform(get(BASE + "/repair-records/9001?customer_id=43").header(Caller.USER_ID_HEADER, 42).header(Caller.ROLE_ID_HEADER, 4))
                .andExpect(status().isOk());
    }

    private static MockHttpServletRequestBuilder asTechnician(MockHttpServletRequestBuilder request) {
        return request.header(Caller.USER_ID_HEADER, 7).header(Caller.ROLE_ID_HEADER, 3);
    }
}
