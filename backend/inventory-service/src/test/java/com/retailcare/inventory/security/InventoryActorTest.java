package com.retailcare.inventory.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.retailcare.inventory.controller.InventoryController;
import com.retailcare.inventory.procurement.ProcurementController;
import com.retailcare.inventory.procurement.ProcurementService;
import com.retailcare.inventory.repository.InventoryRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(
        controllers = {InventoryController.class, ProcurementController.class},
        properties = "security.jwt-secret=R3tailC4reInventoryTestSecret2026Strong")
@Import({
        InventoryAdminWebConfiguration.class,
        InventoryAdminAuthorizationInterceptor.class,
        InventoryAdminJwtVerifier.class
})
class InventoryActorTest {
    private static final String SECRET = "R3tailC4reInventoryTestSecret2026Strong";
    private static final String STOCK_IN = """
            {"warehouse_id":1,"variant_id":21,"quantity":2,"type":"IN","created_by":999}
            """;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockBean
    private JdbcTemplate jdbcTemplate;

    @MockBean
    private InventoryRepository inventoryRepository;

    @MockBean
    private ProcurementService procurementService;

    @Test
    void stockTransactionRecordsTheSignedInUser() throws Exception {
        mockMvc.perform(post("/api/v1/inventory/transactions").contentType(MediaType.APPLICATION_JSON)
                        .content(STOCK_IN).header("Authorization", "Bearer " + token(42)))
                .andExpect(status().isCreated());

        verify(jdbcTemplate).update(contains("INSERT INTO inventory_transactions"),
                (Object) any(), any(), any(), any(), any(), org.mockito.ArgumentMatchers.eq(42));
    }

    @Test
    void internalStockTransactionWithoutUserTokenStillWorks() throws Exception {
        mockMvc.perform(post("/api/v1/inventory/transactions").contentType(MediaType.APPLICATION_JSON)
                        .content(STOCK_IN))
                .andExpect(status().isCreated());

        verify(jdbcTemplate).update(contains("INSERT INTO inventory_transactions"),
                (Object) any(), any(), any(), any(), any(), org.mockito.ArgumentMatchers.isNull());
    }

    @Test
    void purchaseOrderIgnoresTheCreatorSentByTheClient() throws Exception {
        when(procurementService.createOrder(any())).thenReturn(Map.of());

        mockMvc.perform(post("/api/procurement/purchase-orders").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"supplierId\":7,\"createdBy\":999,\"items\":[]}")
                        .header("Authorization", "Bearer " + token(42)))
                .andExpect(status().isCreated());

        var order = ArgumentCaptor.forClass(ProcurementService.PurchaseOrderRequest.class);
        verify(procurementService).createOrder(order.capture());
        assertThat(order.getValue().supplierId()).isEqualTo(7);
        assertThat(order.getValue().createdBy()).isEqualTo(42);
    }

    private String token(int userId) throws Exception {
        String header = encode(objectMapper.writeValueAsBytes(Map.of("alg", "HS256", "typ", "JWT")));
        String claims = encode(objectMapper.writeValueAsBytes(Map.of(
                "sub", String.valueOf(userId), "role_id", 3, "type", "access",
                "exp", Instant.now().plusSeconds(120).getEpochSecond())));
        String signingInput = header + "." + claims;
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return signingInput + "." + encode(mac.doFinal(signingInput.getBytes(StandardCharsets.UTF_8)));
    }

    private String encode(byte[] value) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(value);
    }
}
