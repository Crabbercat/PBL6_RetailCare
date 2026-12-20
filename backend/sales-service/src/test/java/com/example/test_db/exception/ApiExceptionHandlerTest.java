package com.example.test_db.exception;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class ApiExceptionHandlerTest {
    @Test
    void notFoundUsesSharedContract() {
        var response = new ApiExceptionHandler().handleNotFound(new ResourceNotFoundException("Order", 42));
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(response.getBody()).containsEntry("code", "NOT_FOUND")
                .containsEntry("message", "Order not found: 42")
                .containsKey("details");
    }
}
