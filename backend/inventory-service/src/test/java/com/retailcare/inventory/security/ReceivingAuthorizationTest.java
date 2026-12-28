package com.retailcare.inventory.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.retailcare.inventory.controller.DatabaseTableController;
import com.retailcare.inventory.controller.ReceivingController;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.method.HandlerMethod;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ReceivingAuthorizationTest {
    private final InventoryAdminJwtVerifier verifier = mock(InventoryAdminJwtVerifier.class);
    private final InventoryAdminAuthorizationInterceptor interceptor =
            new InventoryAdminAuthorizationInterceptor(verifier, new ObjectMapper());

    @Test
    void staffAndManagersReachOnlyThePurchaseOrderWorkflow() throws Exception {
        var receiving = new HandlerMethod(new ReceivingController(mock(JdbcTemplate.class), null), "details", int.class);
        var tables = new HandlerMethod(new DatabaseTableController(mock(JdbcTemplate.class)), "getTables");

        assertThat(status(1, receiving)).isEqualTo(200);
        assertThat(status(2, receiving)).isEqualTo(200);
        assertThat(status(3, receiving)).isEqualTo(200);
        assertThat(status(4, receiving)).isEqualTo(403);
        assertThat(status(1, tables)).isEqualTo(200);
        assertThat(status(2, tables)).isEqualTo(403);
        assertThat(status(3, tables)).isEqualTo(403);
    }

    @Test
    void procurementListsAreForEmployeesOnly() throws Exception {
        var controller = new com.retailcare.inventory.procurement.ProcurementController(null);
        for (String name : java.util.List.of("purchaseOrders", "suppliers")) {
            var handler = new HandlerMethod(controller, name);
            for (int role : new int[]{1, 2, 3}) assertThat(status(role, handler)).isEqualTo(200);
            assertThat(status(4, handler)).isEqualTo(403);
        }
    }

    @Test
    void dealManagementIsAdminOnly() throws Exception {
        var controller = new com.retailcare.inventory.controller.ProductDealController(mock(JdbcTemplate.class));
        for (var method : controller.getClass().getDeclaredMethods()) {
            var handler = new HandlerMethod(controller, method);
            assertThat(status(1, handler)).isEqualTo(200);
            for (int role : new int[]{2,3,4}) assertThat(status(role, handler)).isEqualTo(403);
            var response = new MockHttpServletResponse();
            assertThat(interceptor.preHandle(new MockHttpServletRequest(), response, handler)).isFalse();
            assertThat(response.getStatus()).isEqualTo(401);
        }
    }

    private int status(int roleId, HandlerMethod handler) throws Exception {
        when(verifier.verifyAccessToken("token")).thenReturn(Map.of("sub", 42, "role_id", roleId));
        var request = new MockHttpServletRequest("GET", "/api/admin/receiving/1");
        request.addHeader("Authorization", "Bearer token");
        var response = new MockHttpServletResponse();
        assertThat(interceptor.preHandle(request, response, handler)).isEqualTo(response.getStatus() == 200);
        return response.getStatus();
    }
}
