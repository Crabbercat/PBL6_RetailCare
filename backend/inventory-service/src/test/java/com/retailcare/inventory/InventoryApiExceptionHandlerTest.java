package com.retailcare.inventory;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

class InventoryApiExceptionHandlerTest {
    @Test
    void mapsConflictToSharedErrorEnvelope() {
        var response = new InventoryApiExceptionHandler()
                .handle(new ResponseStatusException(HttpStatus.CONFLICT, "Key reused with another payload"));
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("code", "INVALID_TRANSITION")
                .containsEntry("message", "Key reused with another payload")
                .containsKey("details");
    }
}
