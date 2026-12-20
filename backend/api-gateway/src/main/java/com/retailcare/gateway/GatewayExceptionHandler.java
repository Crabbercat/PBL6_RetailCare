package com.retailcare.gateway;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

@RestControllerAdvice
public class GatewayExceptionHandler {
    @ExceptionHandler(ResourceAccessException.class)
    public org.springframework.http.ResponseEntity<Map<String, Object>> upstreamTimeout(ResourceAccessException exception) {
        return org.springframework.http.ResponseEntity.status(HttpStatus.GATEWAY_TIMEOUT)
                .body(Map.of("code", "UPSTREAM_ERROR", "message", "Upstream service timed out", "details", List.of()));
    }

    @ExceptionHandler(RestClientException.class)
    public org.springframework.http.ResponseEntity<Map<String, Object>> upstreamFailure(RestClientException exception) {
        return org.springframework.http.ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                .body(Map.of("code", "UPSTREAM_ERROR", "message", "Upstream service is unavailable", "details", List.of()));
    }

    @ExceptionHandler(ResponseStatusException.class)
    public org.springframework.http.ResponseEntity<Map<String, Object>> routeFailure(ResponseStatusException exception) {
        return org.springframework.http.ResponseEntity.status(exception.getStatusCode())
                .body(Map.of("code", exception.getStatusCode().value() == 404 ? "NOT_FOUND" : "VALIDATION_ERROR",
                        "message", exception.getReason() == null ? "Invalid route" : exception.getReason(),
                        "details", List.of()));
    }
}
