package com.retailcare.gateway;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.server.ResponseStatusException;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Locale;
import java.util.Set;

@RestController
public class ServiceProxyController {
    private static final Set<String> HOP_BY_HOP_HEADERS = Set.of(
            "connection", "host", "content-length", "transfer-encoding"
    );

    private final RestClient client;
    private final String catalogUrl;
    private final String inventoryUrl;
    private final String procurementUrl;
    private final String salesUrl;
    private final String identityUrl;
    private final String repairUrl;

    public ServiceProxyController(
            RestClient.Builder builder,
            @Value("${services.catalog-url:http://localhost:8082}") String catalogUrl,
            @Value("${services.inventory-url:http://localhost:8082}") String inventoryUrl,
            @Value("${services.procurement-url:http://localhost:8082}") String procurementUrl,
            @Value("${services.sales-url:http://localhost:8084}") String salesUrl,
            @Value("${services.identity-url:http://localhost:8081}") String identityUrl,
            @Value("${services.repair-url:http://localhost:20052}") String repairUrl) {
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(3))
                .build();
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(Duration.ofSeconds(30));
        this.client = builder.requestFactory(requestFactory).build();
        this.catalogUrl = catalogUrl;
        this.inventoryUrl = inventoryUrl;
        this.procurementUrl = procurementUrl;
        this.salesUrl = salesUrl;
        this.identityUrl = identityUrl;
        this.repairUrl = repairUrl;
    }

    @RequestMapping(value = {"/api/{service}/**", "/api/v1/{service}/**"})
    public ResponseEntity<byte[]> proxy(
            @PathVariable String service,
            HttpServletRequest request,
            @RequestBody(required = false) byte[] body) {
        boolean versionedRoute = request.getRequestURI().startsWith("/api/v1/");
        String prefix = versionedRoute ? "/api/v1/" + service : "/api/" + service;
        String requestPath = request.getRequestURI().substring(prefix.length());
        String targetPath = versionedRoute
                ? versionedTargetPath(service, requestPath)
                : legacyTargetPath(service, requestPath);
        String baseUrl = switch (service) {
            case "catalog" -> catalogUrl;
            case "inventory" -> inventoryUrl;
            case "procurement" -> procurementUrl;
            case "sales" -> salesUrl;
            case "identity" -> identityUrl;
            case "repair" -> repairUrl;
            default -> throw new ResponseStatusException(
                    org.springframework.http.HttpStatus.NOT_FOUND, "Unknown API service");
        };

        String query = request.getQueryString();
        String target = baseUrl.replaceAll("/+$", "") + targetPath + (query == null ? "" : "?" + query);
        RestClient.RequestBodySpec spec = client.method(HttpMethod.valueOf(request.getMethod()))
                .uri(target);
        java.util.Collections.list(request.getHeaderNames()).forEach(name -> {
            String normalizedName = name.toLowerCase(Locale.ROOT);
            if (!HOP_BY_HOP_HEADERS.contains(normalizedName)
                    && !normalizedName.equals("origin")
                    && !normalizedName.startsWith("access-control-request-")) {
                spec.header(name, java.util.Collections.list(request.getHeaders(name)).toArray(String[]::new));
            }
        });
        if (body != null && body.length > 0) spec.body(body);
        try {
            return spec.exchange((ignoredRequest, response) -> {
                HttpHeaders headers = new HttpHeaders();
                response.getHeaders().forEach((name, values) -> {
                    String normalizedName = name.toLowerCase(Locale.ROOT);
                    if (!HOP_BY_HOP_HEADERS.contains(normalizedName)
                            && !normalizedName.startsWith("access-control-")) {
                        headers.put(name, values);
                    }
                });
                if (!headers.containsKey(HttpHeaders.CONTENT_TYPE)) {
                    headers.setContentType(MediaType.APPLICATION_JSON);
                }
                return new ResponseEntity<>(
                        response.getBody().readAllBytes(), headers, response.getStatusCode());
            });
        } catch (ResourceAccessException exception) {
            throw new ResponseStatusException(
                    org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE,
                    "Upstream service is unavailable", exception);
        }
    }

    private String legacyTargetPath(String service, String requestPath) {
        return switch (service) {
            case "catalog", "sales", "procurement" -> "/api" + requestPath;
            case "identity" -> requestPath.startsWith("/auth") ? requestPath : "/api" + requestPath;
            case "inventory" -> requestPath;
            case "repair" -> "/api/repair-service/v1" + requestPath;
            default -> throw new ResponseStatusException(
                    org.springframework.http.HttpStatus.NOT_FOUND, "Unknown API service");
        };
    }

    private String versionedTargetPath(String service, String requestPath) {
        return switch (service) {
            case "identity" -> requestPath.startsWith("/auth")
                    ? requestPath
                    : requestPath.startsWith("/api/")
                            ? requestPath
                            : "/api/v1" + requestPath;
            case "inventory" -> {
                if (requestPath.isEmpty() || requestPath.equals("/")) {
                    yield "/api/v1/inventory";
                }
                if (requestPath.startsWith("/api/v1/")) {
                    yield requestPath;
                }
                if (requestPath.startsWith("/warehouses")) {
                    yield "/api/v1" + requestPath;
                }
                if (requestPath.startsWith("/transactions")) {
                    yield "/api/v1/inventory" + requestPath;
                }
                yield "/api/v1/inventory" + requestPath;
            }
            case "catalog", "procurement" -> "/api" + requestPath;
            case "sales" -> requestPath.startsWith("/api/")
                    ? requestPath
                    : "/api" + requestPath;
            case "repair" -> "/api/repair-service/v1" + requestPath;
            default -> throw new ResponseStatusException(
                    org.springframework.http.HttpStatus.NOT_FOUND, "Unknown API service");
        };
    }
}
