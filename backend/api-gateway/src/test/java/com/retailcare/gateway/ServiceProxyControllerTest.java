package com.retailcare.gateway;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;


import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class ServiceProxyControllerTest {
    @Test
    void rewritesSalesRouteAndForwardsTrustedIdentityAndRequestId() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        ServiceProxyController controller = new ServiceProxyController(builder.build(),
                "http://catalog.test", "http://inventory.test", "http://sales.test",
                "http://identity.test", "http://repair.test");
        MockHttpServletRequest request = new MockHttpServletRequest(HttpMethod.GET.name(), "/api/sales/orders");
        request.setQueryString("page=1");
        request.setAttribute("retailcare.userId", 42);
        request.setAttribute("retailcare.roleId", 3);
        request.setAttribute(CorrelationIdFilter.REQUEST_ID_ATTRIBUTE, "req-123");

        server.expect(requestTo("http://sales.test/api/orders?page=1"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header("X-RetailCare-User-Id", "42"))
                .andExpect(header("X-RetailCare-Role-Id", "3"))
                .andExpect(header("X-Request-ID", "req-123"))
                .andRespond(withSuccess("{\"orderId\":1}", MediaType.APPLICATION_JSON));

        var response = controller.proxy("sales", request, null);

        assertThat(response.getStatusCode().value()).isEqualTo(200);
        assertThat(response.getBody()).asString().isEqualTo("{\"orderId\":1}");
        server.verify();
    }

    @Test
    void rewritesProcurementRoute() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        ServiceProxyController controller = new ServiceProxyController(builder.build(),
                "http://catalog.test", "http://inventory.test", "http://sales.test",
                "http://identity.test", "http://repair.test");
        MockHttpServletRequest request = new MockHttpServletRequest(
                HttpMethod.GET.name(), "/api/v1/procurement/suppliers");

        server.expect(requestTo("http://inventory.test/api/procurement/suppliers"))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));

        assertThat(controller.proxy("procurement", request, null).getStatusCode().value()).isEqualTo(200);
        server.verify();
    }

    @Test
    void rewritesVersionedInventoryReservationsToControllerRoute() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        ServiceProxyController controller = new ServiceProxyController(builder.build(),
                "http://catalog.test", "http://inventory.test", "http://sales.test",
                "http://identity.test", "http://repair.test");
        MockHttpServletRequest request = new MockHttpServletRequest(
                HttpMethod.POST.name(), "/api/v1/inventory/reservations");

        server.expect(requestTo("http://inventory.test/api/inventory/reservations"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess("{}", MediaType.APPLICATION_JSON));

        assertThat(controller.proxy("inventory", request, "{}".getBytes()).getStatusCode().value())
                .isEqualTo(200);
        server.verify();
    }
}
