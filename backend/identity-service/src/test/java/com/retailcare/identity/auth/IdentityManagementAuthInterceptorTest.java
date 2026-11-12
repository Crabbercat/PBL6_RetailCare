package com.retailcare.identity.auth;

import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class IdentityManagementAuthInterceptorTest {
    private final JwtTokenService tokens = mock(JwtTokenService.class);
    private final IdentityManagementAuthInterceptor interceptor = new IdentityManagementAuthInterceptor(tokens);

    @Test
    void rejectsUnauthenticatedManagementRequest() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();

        boolean allowed = interceptor.preHandle(new MockHttpServletRequest("GET", "/api/v1/users"), response, new Object());

        assertThat(allowed).isFalse();
        assertThat(response.getStatus()).isEqualTo(HttpServletResponse.SC_UNAUTHORIZED);
    }

    @Test
    void rejectsNonAdminManagementRequest() throws Exception {
        when(tokens.verify("customer-token", "access")).thenReturn(Map.of("type", "access", "sub", 4, "role_id", 4));
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/users");
        request.addHeader("Authorization", "Bearer customer-token");
        MockHttpServletResponse response = new MockHttpServletResponse();

        boolean allowed = interceptor.preHandle(request, response, new Object());

        assertThat(allowed).isFalse();
        assertThat(response.getStatus()).isEqualTo(HttpServletResponse.SC_FORBIDDEN);
    }

    @Test
    void acceptsAdminManagementRequestAndPropagatesIdentity() throws Exception {
        when(tokens.verify("admin-token", "access")).thenReturn(Map.of("type", "access", "sub", 7, "role_id", 1));
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/users");
        request.addHeader("Authorization", "Bearer admin-token");

        boolean allowed = interceptor.preHandle(request, new MockHttpServletResponse(), new Object());

        assertThat(allowed).isTrue();
        assertThat(request.getAttribute("userId")).isEqualTo(7);
        assertThat(request.getAttribute("roleId")).isEqualTo(1);
    }

    @Test
    void acceptsCustomerReadingOwnNotifications() throws Exception {
        when(tokens.verify("customer-token", "access")).thenReturn(Map.of("type", "access", "sub", 4, "role_id", 4));
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/users/4/notifications");
        request.addHeader("Authorization", "Bearer customer-token");

        assertThat(interceptor.preHandle(request, new MockHttpServletResponse(), new Object())).isTrue();
    }

    @Test
    void deniesCustomerReadingAnotherUsersNotifications() throws Exception {
        when(tokens.verify("customer-token", "access")).thenReturn(Map.of("type", "access", "sub", 4, "role_id", 4));
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/users/9/notifications");
        request.addHeader("Authorization", "Bearer customer-token");
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertThat(interceptor.preHandle(request, response, new Object())).isFalse();
        assertThat(response.getStatus()).isEqualTo(HttpServletResponse.SC_FORBIDDEN);
    }
}
