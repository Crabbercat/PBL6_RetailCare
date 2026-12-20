package com.retailcare.repair.servicerequest;

import com.retailcare.repair.common.ApiException;
import org.springframework.http.HttpStatus;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;

class SalesDeviceClientTest {
    @Test
    void checksOwnerAndVariantAgainstSalesResponse() {
        var builder = RestClient.builder();
        var clientBuilder = builder.clone();
        var server = MockRestServiceServer.bindTo(clientBuilder).build();
        var client = new SalesDeviceClient(builder, "http://sales.test");
        org.springframework.test.util.ReflectionTestUtils.setField(client, "client",
                clientBuilder.baseUrl("http://sales.test").build());
        server.expect(requestTo("http://sales.test/api/product-units/by-id/11"))
                .andRespond(withSuccess(
                        "{\"unitId\":11,\"customerId\":42,\"variantId\":7,\"serialNumber\":\"SN-11\"}",
                        MediaType.APPLICATION_JSON));
        server.expect(requestTo("http://sales.test/api/product-units/SN-11/warranty"))
                .andRespond(withSuccess(
                        "{\"warrantyId\":4,\"unitId\":11,\"startDate\":\"2025-01-01T00:00:00\"," +
                                "\"endDate\":\"2030-01-01T00:00:00\",\"status\":\"ACTIVE\"}",
                        MediaType.APPLICATION_JSON));
        server.expect(requestTo("http://sales.test/api/product-units/by-id/11"))
                .andRespond(withSuccess(
                        "{\"unitId\":11,\"customerId\":42,\"variantId\":7,\"serialNumber\":\"SN-11\"}",
                        MediaType.APPLICATION_JSON));
        server.expect(requestTo("http://sales.test/api/product-units/by-id/11"))
                .andRespond(withSuccess(
                        "{\"unitId\":11,\"customerId\":42,\"variantId\":7,\"serialNumber\":\"SN-11\"}",
                        MediaType.APPLICATION_JSON));
        var verified = client.verify(11L, null, 42L, 7L);
        org.assertj.core.api.Assertions.assertThat(verified.warrantyCovered()).isTrue();
        assertThatThrownBy(() -> client.verify(11L, null, 43L, 7L))
                .isInstanceOfSatisfying(ApiException.class, e ->
                        org.assertj.core.api.Assertions.assertThat(e.getStatusCode().value()).isEqualTo(403));
        assertThatThrownBy(() -> client.verify(11L, null, 42L, 8L))
                .isInstanceOfSatisfying(ApiException.class, e ->
                        org.assertj.core.api.Assertions.assertThat(e.getStatusCode().value()).isEqualTo(422));
        server.verify();
    }

    @Test
    void resolvesSerialAndAllowsDeviceWithoutActiveWarranty() {
        var clientBuilder = RestClient.builder();
        var server = MockRestServiceServer.bindTo(clientBuilder).build();
        var client = new SalesDeviceClient(RestClient.builder(), "http://sales.test");
        org.springframework.test.util.ReflectionTestUtils.setField(client, "client",
                clientBuilder.baseUrl("http://sales.test").build());
        server.expect(requestTo("http://sales.test/api/product-units/SN-11"))
                .andRespond(withSuccess(
                        "{\"unitId\":11,\"customerId\":42,\"variantId\":7,\"serialNumber\":\"SN-11\"}",
                        MediaType.APPLICATION_JSON));
        server.expect(requestTo("http://sales.test/api/product-units/SN-11/warranty"))
                .andRespond(withStatus(HttpStatus.NOT_FOUND));

        var verified = client.verify(null, "SN-11", 42L, 7L);

        org.assertj.core.api.Assertions.assertThat(verified.unitId()).isEqualTo(11L);
        org.assertj.core.api.Assertions.assertThat(verified.warrantyStatus()).isEqualTo("NONE");
        org.assertj.core.api.Assertions.assertThat(verified.warrantyCovered()).isFalse();
        server.verify();
    }
}
