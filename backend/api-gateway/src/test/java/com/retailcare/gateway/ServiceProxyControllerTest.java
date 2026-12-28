package com.retailcare.gateway;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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
    void restoresTrustedCheckoutToken() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        ServiceProxyController controller = new ServiceProxyController(builder.build(),
                "http://catalog.test", "http://inventory.test", "http://sales.test",
                "http://identity.test", "http://repair.test");
        org.springframework.test.util.ReflectionTestUtils.setField(controller, "checkoutGatewayToken", "trusted-token");
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/sales/checkout");
        request.setAttribute("retailcare.userId", 42);
        request.addHeader("X-RetailCare-Checkout-Token", "client-token");
        server.expect(requestTo("http://sales.test/api/checkout"))
                .andExpect(header("X-RetailCare-Checkout-Token", "trusted-token"))
                .andRespond(withSuccess());
        controller.proxy("sales", request, null);
        server.verify();
    }

    @ParameterizedTest
    @CsvSource({
            "POST, identity, /api/identity/auth/login, http://identity.test/auth/login",
            "POST, identity, /api/v1/identity/auth/login, http://identity.test/auth/login",
            "GET, identity, /api/v1/identity/users, http://identity.test/api/v1/users",
            "GET, catalog, /api/catalog/products, http://catalog.test/api/products",
            "GET, catalog, /api/v1/catalog/admin/purchase_orders, http://catalog.test/api/admin/purchase_orders",
            "GET, inventory, /api/inventory, http://inventory.test/api/v1/inventory",
            "GET, inventory, /api/inventory/v1/inventory, http://inventory.test/api/v1/inventory",
            "GET, inventory, /api/v1/inventory, http://inventory.test/api/v1/inventory",
            "GET, inventory, /api/v1/inventory/warehouses, http://inventory.test/api/v1/warehouses",
            "POST, inventory, /api/v1/inventory/transactions, http://inventory.test/api/v1/inventory/transactions",
            "POST, inventory, /api/inventory/reservations, http://inventory.test/api/inventory/reservations",
            "GET, repair, /api/repair/api/repair-service/v1/service-requests, http://repair.test/api/repair-service/v1/service-requests",
            "GET, repair, /api/v1/repair/service-requests, http://repair.test/api/repair-service/v1/service-requests",
            "GET, sales, /api/v1/sales/orders, http://sales.test/api/orders"
    })
    void forwardsDocumentedClientRoute(String method, String service, String path, String target) {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        ServiceProxyController controller = new ServiceProxyController(builder.build(),
                "http://catalog.test", "http://inventory.test", "http://sales.test",
                "http://identity.test", "http://repair.test");
        server.expect(requestTo(target)).andExpect(method(HttpMethod.valueOf(method))).andRespond(withSuccess());

        controller.proxy(service, new MockHttpServletRequest(method, path), null);

        server.verify();
    }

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
    void preservesPercentEncodedUtf8QueryStringsWithoutDoubleEncoding() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        ServiceProxyController controller = new ServiceProxyController(builder.build(),
                "http://catalog.test", "http://inventory.test", "http://sales.test",
                "http://identity.test", "http://repair.test");
        MockHttpServletRequest request = new MockHttpServletRequest(HttpMethod.GET.name(), "/api/v1/sales/customers");
        request.setQueryString("keyword=Nguy%E1%BB%85n%20V%C4%83n%20Th%E1%BB%AD&size=10");

        server.expect(requestTo(java.net.URI.create("http://sales.test/api/customers?keyword=Nguy%E1%BB%85n%20V%C4%83n%20Th%E1%BB%AD&size=10")))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));

        var response = controller.proxy("sales", request, null);

        assertThat(response.getStatusCode().value()).isEqualTo(200);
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
