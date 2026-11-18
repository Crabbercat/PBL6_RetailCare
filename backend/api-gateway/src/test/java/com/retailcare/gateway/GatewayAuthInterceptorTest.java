package com.retailcare.gateway;

import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class GatewayAuthInterceptorTest {
    private final JwtTokenVerifier verifier = mock(JwtTokenVerifier.class);

    @Test
    void rejectsMissingBearerTokenWith401() throws Exception {
        GatewayAuthInterceptor interceptor = new GatewayAuthInterceptor(verifier, true);
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertThat(interceptor.preHandle(request("/api/sales/orders", "GET"), response, new Object())).isFalse();
        assertThat(response.getStatus()).isEqualTo(HttpServletResponse.SC_UNAUTHORIZED);
    }

    @Test
    void rejectsExpiredOrInvalidTokenWith401() throws Exception {
        when(verifier.verifyAccess("expired")).thenReturn(null);
        GatewayAuthInterceptor interceptor = new GatewayAuthInterceptor(verifier, true);
        MockHttpServletRequest request = request("/api/sales/orders", "GET");
        request.addHeader("Authorization", "Bearer expired");
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertThat(interceptor.preHandle(request, response, new Object())).isFalse();
        assertThat(response.getStatus()).isEqualTo(HttpServletResponse.SC_UNAUTHORIZED);
    }

    @Test
    void deniesCustomerFromIdentityAdministrationWith403() throws Exception {
        when(verifier.verifyAccess("customer")).thenReturn(Map.of("sub", "42", "role_id", 4, "type", "access"));
        GatewayAuthInterceptor interceptor = new GatewayAuthInterceptor(verifier, true);
        MockHttpServletRequest request = request("/api/identity/v1/users", "GET");
        request.addHeader("Authorization", "Bearer customer");
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertThat(interceptor.preHandle(request, response, new Object())).isFalse();
        assertThat(response.getStatus()).isEqualTo(HttpServletResponse.SC_FORBIDDEN);
    }

    @Test
    void acceptsCustomerNotificationRequestsForDownstreamOwnershipCheck() throws Exception {
        when(verifier.verifyAccess("customer")).thenReturn(Map.of("sub", "42", "role_id", 4, "type", "access"));
        GatewayAuthInterceptor interceptor = new GatewayAuthInterceptor(verifier, true);

        MockHttpServletRequest listRequest = request("/api/identity/v1/users/42/notifications", "GET");
        listRequest.addHeader("Authorization", "Bearer customer");
        MockHttpServletRequest readRequest = request("/api/identity/v1/notifications/7/read", "PATCH");
        readRequest.addHeader("Authorization", "Bearer customer");
        MockHttpServletRequest deleteRequest = request("/api/identity/v1/notifications/7", "DELETE");
        deleteRequest.addHeader("Authorization", "Bearer customer");

        assertThat(interceptor.preHandle(listRequest, new MockHttpServletResponse(), new Object())).isTrue();
        assertThat(interceptor.preHandle(readRequest, new MockHttpServletResponse(), new Object())).isTrue();
        assertThat(interceptor.preHandle(deleteRequest, new MockHttpServletResponse(), new Object())).isTrue();
    }

    @Test
    void deniesCustomerFromCatalogMutationWith403() throws Exception {
        when(verifier.verifyAccess("customer")).thenReturn(Map.of("sub", "42", "role_id", 4, "type", "access"));
        GatewayAuthInterceptor interceptor = new GatewayAuthInterceptor(verifier, true);
        MockHttpServletRequest request = request("/api/catalog/products", "POST");
        request.addHeader("Authorization", "Bearer customer");
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertThat(interceptor.preHandle(request, response, new Object())).isFalse();
        assertThat(response.getStatus()).isEqualTo(HttpServletResponse.SC_FORBIDDEN);
    }

    @Test
    void acceptsAdminAndPublishesTrustedIdentityAttributes() throws Exception {
        when(verifier.verifyAccess("admin")).thenReturn(Map.of("sub", "1", "role_id", 1, "type", "access"));
        GatewayAuthInterceptor interceptor = new GatewayAuthInterceptor(verifier, true);
        MockHttpServletRequest request = request("/api/sales/orders", "GET");
        request.addHeader("Authorization", "Bearer admin");
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertThat(interceptor.preHandle(request, response, new Object())).isTrue();
        assertThat(request.getAttribute("retailcare.userId")).isEqualTo(1);
        assertThat(request.getAttribute("retailcare.roleId")).isEqualTo(1);
    }

    private static MockHttpServletRequest request(String path, String method) {
        return new MockHttpServletRequest(method, path);
    }
}
