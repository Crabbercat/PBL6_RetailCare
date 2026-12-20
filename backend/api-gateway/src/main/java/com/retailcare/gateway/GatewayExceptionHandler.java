package com.retailcare.gateway;

import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

import java.net.SocketTimeoutException;
import java.net.http.HttpTimeoutException;
import java.util.Map;

@RestControllerAdvice
public class GatewayExceptionHandler {
    @ExceptionHandler(ResourceAccessException.class)
    public ResponseEntity<Map<String, Object>> upstreamFailure(ResourceAccessException exception) {
        Throwable cause = exception;
        while (cause.getCause() != null) {
            cause = cause.getCause();
        }
        if (cause instanceof SocketTimeoutException
                || cause instanceof HttpTimeoutException
                || cause.getMessage() != null && cause.getMessage().toLowerCase().contains("timed out")) {
            return ResponseEntity.status(HttpStatus.GATEWAY_TIMEOUT)
                    .body(error("UPSTREAM_TIMEOUT", "Upstream service timed out"));
        }
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                .body(error("UPSTREAM_CONNECTION_FAILURE", "Upstream service is unavailable"));
    }

    @ExceptionHandler(CallNotPermittedException.class)
    public ResponseEntity<Map<String, Object>> circuitOpen(CallNotPermittedException exception) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(error("UPSTREAM_CIRCUIT_OPEN", "Upstream service circuit is open"));
    }

    @ExceptionHandler(RestClientException.class)
    public ResponseEntity<Map<String, Object>> upstreamFailure(RestClientException exception) {
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                .body(error("UPSTREAM_FAILURE", "Upstream service is unavailable"));
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> routeFailure(ResponseStatusException exception) {
        String code = exception.getStatusCode().value() == 404 ? "NOT_FOUND" : "VALIDATION_ERROR";
        String message = exception.getReason() == null ? "Invalid route" : exception.getReason();
        return ResponseEntity.status(exception.getStatusCode()).body(error(code, message));
    }

    private Map<String, Object> error(String code, String message) {
        return Map.of("error", code, "message", message);
    }
}
