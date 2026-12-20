package com.retailcare.inventory.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.retailcare.inventory.controller.DatabaseTableController;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doReturn;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(
        controllers = DatabaseTableController.class,
        properties = "security.jwt-secret=R3tailC4reInventoryTestSecret2026Strong")
@Import({
        InventoryAdminWebConfiguration.class,
        InventoryAdminAuthorizationInterceptor.class,
        InventoryAdminJwtVerifier.class
})
class DatabaseTableControllerAuthorizationTest {
    private static final String SECRET = "R3tailC4reInventoryTestSecret2026Strong";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockBean
    private JdbcTemplate jdbcTemplate;

    @Test
    void directRequestsWithoutBearerTokenAreRejected() throws Exception {
        mockMvc.perform(get("/api/admin/tables"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void forgedBearerTokenIsRejected() throws Exception {
        mockMvc.perform(get("/api/admin/tables")
                        .header("Authorization", "Bearer forged.token.value"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void validNonAdministratorTokenIsForbidden() throws Exception {
        mockMvc.perform(get("/api/admin/tables")
                        .header("Authorization", "Bearer " + token(3)))
                .andExpect(status().isForbidden());
    }

    @Test
    @SuppressWarnings("unchecked")
    void administratorTokenCanReachTheControllerDirectly() throws Exception {
        doReturn(null).when(jdbcTemplate).execute(any(ConnectionCallback.class));

        mockMvc.perform(get("/api/admin/tables")
                        .header("Authorization", "Bearer " + token(1)))
                .andExpect(status().isOk());
    }

    private String token(int roleId) throws Exception {
        String header = encode(objectMapper.writeValueAsBytes(Map.of("alg", "HS256", "typ", "JWT")));
        String claims = encode(objectMapper.writeValueAsBytes(Map.of(
                "sub", 42,
                "role_id", roleId,
                "type", "access",
                "exp", Instant.now().plusSeconds(120).getEpochSecond())));
        String signingInput = header + "." + claims;
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return signingInput + "." + Base64.getUrlEncoder().withoutPadding()
                .encodeToString(mac.doFinal(signingInput.getBytes(StandardCharsets.UTF_8)));
    }

    private String encode(byte[] value) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(value);
    }
}
