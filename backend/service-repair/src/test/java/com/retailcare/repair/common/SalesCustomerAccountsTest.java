package com.retailcare.repair.common;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.HttpServerErrorException;
import org.springframework.web.client.RestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/** Sales' customer lookup: the account of a customer, none when missing, and failures are not swallowed. */
class SalesCustomerAccountsTest {

    private MockRestServiceServer sales;
    private SalesCustomerAccounts accounts;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        sales = MockRestServiceServer.bindTo(builder).build();
        accounts = new SalesCustomerAccounts(builder, "http://sales-service:8084/");
    }

    @Test
    void returnsTheUserOfTheCustomer() {
        sales.expect(requestTo("http://sales-service:8084/api/customers/42")).andRespond(withSuccess(
                "{\"customerId\":42,\"userId\":420,\"fullname\":\"Nguyễn Văn A\"}", MediaType.APPLICATION_JSON));

        assertThat(accounts.userIdOf(42)).isEqualTo(420L);
    }

    @Test
    void customerWithoutAccountOrMissingHasNoUser() {
        sales.expect(requestTo("http://sales-service:8084/api/customers/42")).andRespond(withSuccess(
                "{\"customerId\":42,\"userId\":null}", MediaType.APPLICATION_JSON));
        sales.expect(requestTo("http://sales-service:8084/api/customers/43")).andRespond(withStatus(HttpStatus.NOT_FOUND));

        assertThat(accounts.userIdOf(42)).isNull();
        assertThat(accounts.userIdOf(43)).isNull();
    }

    @Test
    void salesFailureIsNotTreatedAsOwnership() {
        sales.expect(requestTo("http://sales-service:8084/api/customers/42")).andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE));

        assertThatThrownBy(() -> accounts.userIdOf(42)).isInstanceOf(HttpServerErrorException.class);
    }
}
