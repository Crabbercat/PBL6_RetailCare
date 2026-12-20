package com.retailcare.gateway;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import java.net.http.HttpClient;
import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.Set;

@RestController
public class ServiceProxyController {
    @Value("${CHECKOUT_GATEWAY_TOKEN:}")
    private String checkoutGatewayToken;
    private static final Logger log = LoggerFactory.getLogger(ServiceProxyController.class);
    private static final Set<String> HOP_BY_HOP_HEADERS = Set.of(
            "connection", "host", "content-length", "transfer-encoding",
            "x-retailcare-user-id", "x-retailcare-role-id"
    );
    private static final Set<String> CORS_HEADERS = Set.of(
            "access-control-allow-origin", "access-control-allow-credentials",
            "access-control-allow-methods", "access-control-allow-headers",
            "access-control-expose-headers", "access-control-max-age"
    );

    private final RestClient client;
    private final String catalogUrl;
    private final String inventoryUrl;
    private final String salesUrl;
    private final String identityUrl;
    private final String repairUrl;

    @Autowired
    public ServiceProxyController(
            RestClient.Builder builder,
            @Value("${services.catalog-url:http://localhost:8082}") String catalogUrl,
            @Value("${services.inventory-url:http://localhost:8082}") String inventoryUrl,
            @Value("${services.sales-url:http://localhost:8084}") String salesUrl,
            @Value("${services.identity-url:http://localhost:8081}") String identityUrl,
            @Value("${services.repair-url:http://localhost:8085}") String repairUrl,
            @Value("${gateway.connect-timeout-ms:2000}") long connectTimeoutMs,
            @Value("${gateway.read-timeout-ms:10000}") long readTimeoutMs) {
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(Duration.ofMillis(connectTimeoutMs)).build());
        requestFactory.setReadTimeout(Duration.ofMillis(readTimeoutMs));
        this.client = builder.requestFactory(requestFactory).build();
        this.catalogUrl = catalogUrl;
        this.inventoryUrl = inventoryUrl;
        this.salesUrl = salesUrl;
        this.identityUrl = identityUrl;
        this.repairUrl = repairUrl;
    }

    ServiceProxyController(RestClient client, String catalogUrl, String inventoryUrl, String salesUrl,
                           String identityUrl, String repairUrl) {
        this.client = client;
        this.catalogUrl = catalogUrl;
        this.inventoryUrl = inventoryUrl;
        this.salesUrl = salesUrl;
        this.identityUrl = identityUrl;
        this.repairUrl = repairUrl;
    }

    @RequestMapping(value = {"/api/{service}/**", "/api/v1/{service}/**"})
    public ResponseEntity<byte[]> proxy(
            @PathVariable String service,
            HttpServletRequest request,
            @RequestBody(required = false) byte[] body) {
        String prefix = request.getRequestURI().startsWith("/api/v1/")
                ? "/api/v1/" + service : "/api/" + service;
        String requestPath = request.getRequestURI().substring(prefix.length());
        boolean versioned = prefix.startsWith("/api/v1/");
        String targetPath = switch (service) {
            case "catalog" -> "/api" + requestPath;
            case "sales" -> "/api" + requestPath;
            case "identity" -> requestPath.startsWith("/auth/") ? requestPath
                    : versioned ? "/api/v1" + requestPath : "/api" + requestPath;
            case "inventory" -> requestPath.startsWith("/v1/inventory")
                    ? "/api" + requestPath
                    : requestPath.startsWith("/reservations")
                    ? "/api/inventory" + requestPath
                    : requestPath.startsWith("/warehouses")
                    ? "/api/v1" + requestPath
                    : "/api/v1/inventory" + requestPath;
            case "repair" -> versioned ? "/api/repair-service/v1" + requestPath : requestPath;
            default -> throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.NOT_FOUND, "Unknown gateway service");
        };
        String baseUrl = switch (service) {
            case "catalog" -> catalogUrl;
            case "inventory" -> inventoryUrl;
            case "sales" -> salesUrl;
            case "identity" -> identityUrl;
            case "repair" -> repairUrl;
            default -> throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.NOT_FOUND, "Unknown gateway service");
        };

        String query = request.getQueryString();
        String target = baseUrl.replaceAll("/+$", "") + targetPath + (query == null ? "" : "?" + query);
        RestClient.RequestBodySpec spec = client.method(org.springframework.http.HttpMethod.valueOf(request.getMethod()))
                .uri(target);
        java.util.Collections.list(request.getHeaderNames()).forEach(name -> {
            String lowerName = name.toLowerCase();
            if (!HOP_BY_HOP_HEADERS.contains(lowerName)
                    && !"x-retailcare-user-id".equals(lowerName)
                    && !"x-retailcare-role-id".equals(lowerName)
                    && !"x-retailcare-checkout-token".equals(lowerName)) {
                spec.header(name, java.util.Collections.list(request.getHeaders(name)).toArray(String[]::new));
            }
        });
        // These headers are created only after GatewayAuthInterceptor verifies the
        // bearer token. Strip client-supplied copies above to prevent identity spoofing.
        Object userId = request.getAttribute("retailcare.userId");
        Object roleId = request.getAttribute("retailcare.roleId");
        if (userId != null) spec.header("X-RetailCare-User-Id", String.valueOf(userId));
        if (roleId != null) spec.header("X-RetailCare-Role-Id", String.valueOf(roleId));
        if (userId != null && "sales".equals(service) && checkoutGatewayToken != null
                && !checkoutGatewayToken.isBlank()
                && (targetPath.matches("/api/checkout(?:/[0-9]+)?")
                    || targetPath.matches("/api/orders/[0-9]+/cancel"))) {
            spec.header("X-RetailCare-Checkout-Token", checkoutGatewayToken);
        }
        Object requestId = request.getAttribute(CorrelationIdFilter.REQUEST_ID_ATTRIBUTE);
        if (requestId != null) spec.header("X-Request-ID", String.valueOf(requestId));
        if (body != null && body.length > 0) spec.body(body);
        long startedAt = System.nanoTime();
        return spec.exchange((ignoredRequest, response) -> {
            HttpHeaders headers = new HttpHeaders();
            response.getHeaders().forEach((name, values) -> {
                String lowerName = name.toLowerCase();
                if (!HOP_BY_HOP_HEADERS.contains(lowerName) && !CORS_HEADERS.contains(lowerName)) {
                    headers.put(name, values);
                }
            });
            if (!headers.containsKey(HttpHeaders.CONTENT_TYPE)) headers.setContentType(MediaType.APPLICATION_JSON);
            log.info("gateway_proxy service={} method={} path={} status={} duration_ms={}", service,
                    request.getMethod(), requestPath, response.getStatusCode().value(),
                    (System.nanoTime() - startedAt) / 1_000_000);
            byte[] responseBody = response.getBody() == null ? new byte[0] : response.getBody().readAllBytes();
            return new ResponseEntity<>(responseBody, headers, response.getStatusCode());
        });
    }
}
