package com.retailcare.gateway;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClientException;

import java.util.Map;

@RestControllerAdvice
public class GatewayExceptionHandler {
    @ExceptionHandler(ResourceAccessException.class)
    public org.springframework.http.ResponseEntity<Map<String, String>> upstreamTimeout(ResourceAccessException exception) {
        return org.springframework.http.ResponseEntity.status(HttpStatus.GATEWAY_TIMEOUT)
                .body(Map.of("message", "Upstream service timed out"));
    }

    @ExceptionHandler(RestClientException.class)
    public org.springframework.http.ResponseEntity<Map<String, String>> upstreamFailure(RestClientException exception) {
        return org.springframework.http.ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                .body(Map.of("message", "Upstream service is unavailable"));
    }
}
