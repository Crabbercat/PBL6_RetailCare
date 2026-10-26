package com.retailcare.repair;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.retailcare.repair.api.model.CreateServiceRequestCommand;
import com.retailcare.repair.api.model.CreateServiceRequestItemCommand;
import com.retailcare.repair.api.model.ServiceRequestResult;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.LongStream;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * Whole application on repair-test-db (application-test.yml), driven through MockMvc. Every test starts from empty
 * repair tables.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
public abstract class IntegrationTest {

    protected static final String BASE = "/api/repair-service/v1";
    protected static final long TECHNICIAN = 7L;
    protected static final long CUSTOMER = 42L;

    @Autowired
    protected MockMvc mvc;
    @Autowired
    protected JdbcTemplate jdbc;
    @Autowired
    protected ObjectMapper json;

    @BeforeEach
    void emptyRepairTables() {
        jdbc.execute("TRUNCATE service_requests, service_request_items, repair_records, repair_history, "
                + "repair_service_idempotency_keys RESTART IDENTITY CASCADE");
    }

    protected MvcResult send(MockHttpServletRequestBuilder request, Object body) throws Exception {
        return mvc.perform(request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body))).andReturn();
    }

    protected static CreateServiceRequestCommand createCommand(UUID key, int items) {
        List<CreateServiceRequestItemCommand> devices = LongStream.range(0, items)
                .mapToObj(i -> new CreateServiceRequestItemCommand(1503L + i, "Vỏ trầy")).toList();
        return new CreateServiceRequestCommand(key, TECHNICIAN, CUSTOMER, "Máy không lên nguồn", devices);
    }

    protected ServiceRequestResult createRequest(int items) throws Exception {
        MvcResult result = send(post(BASE + "/service-requests"), createCommand(UUID.randomUUID(), items));
        return json.readValue(result.getResponse().getContentAsString(), ServiceRequestResult.class);
    }

    protected int count(String table) {
        return jdbc.queryForObject("SELECT count(*) FROM " + table, Integer.class);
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
