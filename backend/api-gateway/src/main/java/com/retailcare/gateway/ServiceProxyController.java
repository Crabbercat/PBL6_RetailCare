package com.retailcare.gateway;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;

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
            @Value("${services.repair-url:http://localhost:8085}") String repairUrl) {
        this.client = builder.build();
        this.catalogUrl = catalogUrl;
        this.inventoryUrl = inventoryUrl;
        this.procurementUrl = procurementUrl;
        this.salesUrl = salesUrl;
        this.identityUrl = identityUrl;
        this.repairUrl = repairUrl;
    }

    @RequestMapping(value = "/api/{service}/**")
    public ResponseEntity<byte[]> proxy(
            @PathVariable String service,
            HttpServletRequest request,
            @RequestBody(required = false) byte[] body) {
        String prefix = "/api/" + service;
        String requestPath = request.getRequestURI().substring(prefix.length());
        String targetPath = switch (service) {
            case "catalog" -> "/api" + requestPath;
            case "sales" -> "/api" + requestPath;
            case "identity" -> requestPath.startsWith("/auth/") ? requestPath : "/api" + requestPath;
            case "inventory", "repair" -> requestPath;
            case "procurement" -> "/api" + requestPath;
            default -> throw new IllegalArgumentException("Unknown gateway service: " + service);
        };
        String baseUrl = switch (service) {
            case "catalog" -> catalogUrl;
            case "inventory" -> inventoryUrl;
            case "procurement" -> procurementUrl;
            case "sales" -> salesUrl;
            case "identity" -> identityUrl;
            case "repair" -> repairUrl;
            default -> throw new IllegalArgumentException("Unknown gateway service: " + service);
        };

        String query = request.getQueryString();
        String target = baseUrl.replaceAll("/+$", "") + targetPath + (query == null ? "" : "?" + query);
        RestClient.RequestBodySpec spec = client.method(org.springframework.http.HttpMethod.valueOf(request.getMethod()))
                .uri(target);
        java.util.Collections.list(request.getHeaderNames()).forEach(name -> {
            if (!HOP_BY_HOP_HEADERS.contains(name.toLowerCase())) {
                spec.header(name, java.util.Collections.list(request.getHeaders(name)).toArray(String[]::new));
            }
        });
        if (body != null && body.length > 0) spec.body(body);
        return spec.exchange((ignoredRequest, response) -> {
            HttpHeaders headers = new HttpHeaders();
            response.getHeaders().forEach((name, values) -> {
                if (!HOP_BY_HOP_HEADERS.contains(name.toLowerCase())) headers.put(name, values);
            });
            if (!headers.containsKey(HttpHeaders.CONTENT_TYPE)) headers.setContentType(MediaType.APPLICATION_JSON);
            return new ResponseEntity<>(response.getBody().readAllBytes(), headers, response.getStatusCode());
        });
    }
}
