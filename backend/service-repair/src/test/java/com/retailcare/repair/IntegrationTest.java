package com.retailcare.repair;

import com.atlassian.oai.validator.OpenApiInteractionValidator;
import com.atlassian.oai.validator.mockmvc.OpenApiValidationMatchers;
import com.atlassian.oai.validator.report.LevelResolver;
import com.atlassian.oai.validator.report.ValidationReport;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.retailcare.repair.api.model.CreateServiceRequestCommand;
import com.retailcare.repair.api.model.CreateServiceRequestItemCommand;
import com.retailcare.repair.api.model.ServiceRequestResult;
import com.retailcare.repair.common.Caller;
import com.retailcare.repair.common.CustomerAccounts;
import com.retailcare.repair.servicerequest.SalesDeviceClient;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.MockMvcBuilderCustomizer;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.LongStream;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/**
 * Whole application on repair-test-db (application-test.yml), driven through MockMvc. Every test starts from empty
 * repair tables, and every request and response is checked against openapi-v1.yaml. Requests carry the identity
 * headers the API Gateway adds; by default the caller is the technician.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import({IntegrationTest.ContractValidation.class, IntegrationTest.SalesAccounts.class})
public abstract class IntegrationTest {

    protected static final String BASE = "/api/repair-service/v1";
    protected static final long TECHNICIAN = 7L;
    protected static final long CUSTOMER = 42L;
    /** Sales accounts (stubbed, see SalesAccounts): customer 42 belongs to user 420, customer 43 to user 430. */
    protected static final long CUSTOMER_USER = 420L;
    protected static final long OTHER_CUSTOMER_USER = 430L;
    protected static final int STAFF_ROLE = 3;
    protected static final int CUSTOMER_ROLE = 4;

    @Autowired
    protected MockMvc mvc;
    @Autowired
    protected JdbcTemplate jdbc;
    @Autowired
    protected ObjectMapper json;

    @MockBean
    protected SalesDeviceClient salesDeviceClient;

    @BeforeEach
    void emptyRepairTables() {
        jdbc.execute("TRUNCATE service_requests, service_request_items, repair_records, repair_history, "
                + "repair_service_idempotency_keys RESTART IDENTITY CASCADE");
        when(salesDeviceClient.verify(any(), any(), any(), any()))
                .thenAnswer(invocation -> new SalesDeviceClient.VerifiedDevice(
                        invocation.getArgument(0),
                        invocation.getArgument(1),
                        "ACTIVE",
                        true));
    }

    /**
     * A write request: the key goes in the Idempotency-Key header, and unset optional fields are left out of the
     * body, as the contract has no null for them (e.g. note).
     */
    protected MvcResult sendAs(long userId, int roleId, MockHttpServletRequestBuilder request, UUID idempotencyKey,
                               Object body) throws Exception {
        String content = json.copy().setSerializationInclusion(JsonInclude.Include.NON_NULL).writeValueAsString(body);
        return mvc.perform(as(request, userId, roleId).header("Idempotency-Key", idempotencyKey)
                .contentType(MediaType.APPLICATION_JSON).content(content)).andReturn();
    }

    /** A write request by the technician. */
    protected MvcResult send(MockHttpServletRequestBuilder request, UUID idempotencyKey, Object body) throws Exception {
        return sendAs(TECHNICIAN, STAFF_ROLE, request, idempotencyKey, body);
    }

    /** A write request by the technician with a fresh Idempotency-Key. */
    protected MvcResult send(MockHttpServletRequestBuilder request, Object body) throws Exception {
        return send(request, UUID.randomUUID(), body);
    }

    /** A write request by the customer with a fresh Idempotency-Key. */
    protected MvcResult sendAsCustomer(MockHttpServletRequestBuilder request, Object body) throws Exception {
        return sendAs(CUSTOMER_USER, CUSTOMER_ROLE, request, UUID.randomUUID(), body);
    }

    /** Status code of a GET by the given caller. */
    protected int read(String uri, long userId, int roleId) throws Exception {
        return mvc.perform(as(get(uri), userId, roleId)).andReturn().getResponse().getStatus();
    }

    /** Identity headers the API Gateway adds after verifying the access token. */
    protected static MockHttpServletRequestBuilder as(MockHttpServletRequestBuilder request, long userId, int roleId) {
        return request.header(Caller.USER_ID_HEADER, userId).header(Caller.ROLE_ID_HEADER, roleId);
    }

    protected static CreateServiceRequestCommand createCommand(int items) {
        List<CreateServiceRequestItemCommand> devices = LongStream.range(0, items)
                .mapToObj(i -> new CreateServiceRequestItemCommand(1503L + i, "Vỏ trầy")
                        .unitId(9000L + i).serialNumber("SN-" + (9000L + i))).toList();
        return new CreateServiceRequestCommand(CUSTOMER, "Máy không lên nguồn", devices);
    }

    protected ServiceRequestResult createRequest(int items) throws Exception {
        MvcResult result = send(post(BASE + "/service-requests"), createCommand(items));
        return json.readValue(result.getResponse().getContentAsString(), ServiceRequestResult.class);
    }

    protected int count(String table) {
        return jdbc.queryForObject("SELECT count(*) FROM " + table, Integer.class);
    }

    /** Fails any MockMvc call whose request or response breaks the contract; paths outside it are not checked. */
    @TestConfiguration
    static class ContractValidation {

        @Bean
        MockMvcBuilderCustomizer validateAgainstContract() {
            OpenApiInteractionValidator validator = OpenApiInteractionValidator
                    .createForSpecificationUrl(Path.of("src/main/resources/openapi/v1/openapi-v1.yaml").toUri().toString())
                    .withLevelResolver(LevelResolver.create()
                            .withLevel("validation.request.path.missing", ValidationReport.Level.IGNORE)
                            .withLevel("validation.response.path.missing", ValidationReport.Level.IGNORE)
                            // Tests send requests without the Gateway's identity headers on purpose (401); the
                            // service rejects any request missing a required header, so nothing slips through.
                            .withLevel("validation.request.parameter.header.missing", ValidationReport.Level.IGNORE)
                            .build())
                    .build();
            return builder -> builder.alwaysExpect(OpenApiValidationMatchers.openApi().isValid(validator));
        }
    }

    /** Sales is not part of the test stack: the customer accounts are fixed here. */
    @TestConfiguration
    static class SalesAccounts {

        @Bean
        @Primary
        CustomerAccounts customerAccounts() {
            return Map.of(CUSTOMER, CUSTOMER_USER, 43L, OTHER_CUSTOMER_USER)::get;
        }
    }

    /** Starts the calls at the same moment on separate threads and returns their results in order. */
    protected static <T> List<T> concurrently(List<Callable<T>> calls) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(calls.size());
        try {
            CountDownLatch start = new CountDownLatch(1);
            List<Future<T>> futures = calls.stream().map(call -> pool.submit(() -> {
                start.await();
                return call.call();
            })).toList();
            start.countDown();
            List<T> results = new ArrayList<>();
            for (Future<T> future : futures) {
                results.add(future.get());
            }
            return results;
        } finally {
            pool.shutdownNow();
        }
    }
}
