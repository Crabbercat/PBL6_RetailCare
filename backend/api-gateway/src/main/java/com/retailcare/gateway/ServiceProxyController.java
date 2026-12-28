package com.retailcare.gateway;

import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import io.github.resilience4j.retry.RetryRegistry;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Locale;
import java.util.Set;

@RestController
public class ServiceProxyController {
    private static final Logger log = LoggerFactory.getLogger(ServiceProxyController.class);
    private static final Set<String> HOP_BY_HOP_HEADERS = Set.of(
            "connection", "host", "content-length", "transfer-encoding",
            "x-retailcare-user-id", "x-retailcare-role-id", "x-retailcare-checkout-token"
    );

    private final RestClient client;
    private final String catalogUrl;
    private final String inventoryUrl;
    private final String procurementUrl;
    private final String salesUrl;
    private final String identityUrl;
    private final String repairUrl;
    private final CircuitBreaker circuitBreaker;
    private final io.github.resilience4j.retry.Retry retry;
    @Value("${CHECKOUT_GATEWAY_TOKEN:}")
    private String checkoutGatewayToken = "";

    @Autowired
    public ServiceProxyController(
            RestClient.Builder builder,
            @Value("${services.catalog-url:http://localhost:8082}") String catalogUrl,
            @Value("${services.inventory-url:http://localhost:8082}") String inventoryUrl,
            @Value("${services.procurement-url:http://localhost:8082}") String procurementUrl,
            @Value("${services.sales-url:http://localhost:8084}") String salesUrl,
            @Value("${services.identity-url:http://localhost:8081}") String identityUrl,
            @Value("${services.repair-url:http://localhost:20052}") String repairUrl,
            @Value("${gateway.connect-timeout-ms:2000}") long connectTimeoutMs,
            @Value("${gateway.read-timeout-ms:10000}") long readTimeoutMs,
            CircuitBreakerRegistry circuitBreakerRegistry,
            RetryRegistry retryRegistry) {
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(Duration.ofMillis(connectTimeoutMs)).build());
        requestFactory.setReadTimeout(Duration.ofMillis(readTimeoutMs));
        this.client = builder.requestFactory(requestFactory).build();
        this.catalogUrl = catalogUrl;
        this.inventoryUrl = inventoryUrl;
        this.procurementUrl = procurementUrl;
        this.salesUrl = salesUrl;
        this.identityUrl = identityUrl;
        this.repairUrl = repairUrl;
        this.circuitBreaker = circuitBreakerRegistry.circuitBreaker("gatewayUpstream");
        this.retry = retryRegistry.retry("gatewayRead");
    }

    ServiceProxyController(RestClient client, String catalogUrl, String inventoryUrl, String salesUrl,
                           String identityUrl, String repairUrl) {
        this.client = client;
        this.catalogUrl = catalogUrl;
        this.inventoryUrl = inventoryUrl;
        this.procurementUrl = inventoryUrl;
        this.salesUrl = salesUrl;
        this.identityUrl = identityUrl;
        this.repairUrl = repairUrl;
        this.circuitBreaker = CircuitBreakerRegistry.ofDefaults().circuitBreaker("gatewayUpstream");
        this.retry = RetryRegistry.ofDefaults().retry("gatewayRead");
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
                .uri(java.net.URI.create(target));
        java.util.Collections.list(request.getHeaderNames()).forEach(name -> {
            String normalizedName = name.toLowerCase(Locale.ROOT);
            if (!HOP_BY_HOP_HEADERS.contains(normalizedName)
                    && !normalizedName.equals("origin")
                    && !normalizedName.startsWith("access-control-request-")) {
                spec.header(name, java.util.Collections.list(request.getHeaders(name)).toArray(String[]::new));
            }
        });
        // These headers are created only after GatewayAuthInterceptor verifies the
        // bearer token. Strip client-supplied copies above to prevent identity spoofing.
        Object userId = request.getAttribute("retailcare.userId");
        Object roleId = request.getAttribute("retailcare.roleId");
        if (userId != null) spec.header("X-RetailCare-User-Id", String.valueOf(userId));
        if (roleId != null) spec.header("X-RetailCare-Role-Id", String.valueOf(roleId));
        if (userId != null && "sales".equals(service) && !checkoutGatewayToken.isBlank()
                && (targetPath.matches("/api/checkout(?:/[0-9]+)?")
                    || targetPath.matches("/api/orders/[0-9]+/cancel"))) {
            spec.header("X-RetailCare-Checkout-Token", checkoutGatewayToken);
        }
        Object requestId = request.getAttribute(CorrelationIdFilter.REQUEST_ID_ATTRIBUTE);
        if (requestId != null) spec.header("X-Request-ID", String.valueOf(requestId));
        if (body != null && body.length > 0) spec.body(body);
        long startedAt = System.nanoTime();
        java.util.function.Supplier<ResponseEntity<byte[]>> upstreamCall = () -> spec.exchange((ignoredRequest, response) -> {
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
            log.info("gateway_proxy service={} method={} path={} status={} duration_ms={}", service,
                    request.getMethod(), requestPath, response.getStatusCode().value(),
                    (System.nanoTime() - startedAt) / 1_000_000);
            return new ResponseEntity<>(
                    response.getBody() == null ? new byte[0] : response.getBody().readAllBytes(),
                    headers, response.getStatusCode());
        });
        boolean readOnly = Set.of("GET", "HEAD", "OPTIONS").contains(request.getMethod());
        if (readOnly) {
            return circuitBreaker.executeSupplier(() -> retry.executeSupplier(upstreamCall));
        }
        return circuitBreaker.executeSupplier(upstreamCall);
    }

    private String legacyTargetPath(String service, String requestPath) {
        return switch (service) {
            case "catalog", "sales" -> "/api" + requestPath;
            case "procurement" -> "/api/procurement" + requestPath;
            case "identity" -> requestPath.startsWith("/auth") ? requestPath : "/api" + requestPath;
            case "inventory" -> requestPath.startsWith("/v1/inventory")
                    ? "/api" + requestPath
                    : requestPath.startsWith("/warehouses")
                    ? "/api/v1" + requestPath
                    : requestPath.startsWith("/reservations")
                    ? "/api/inventory" + requestPath
                    : "/api/v1/inventory" + requestPath;
            case "repair" -> requestPath.startsWith("/api/repair-service/v1/")
                    || requestPath.equals("/api/repair-service/v1")
                    ? requestPath : "/api/repair-service/v1" + requestPath;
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
                if (requestPath.startsWith("/reservations")) {
                    yield "/api/inventory" + requestPath;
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
            case "catalog" -> "/api" + requestPath;
            case "procurement" -> "/api/procurement" + requestPath;
            case "sales" -> requestPath.startsWith("/api/")
                    ? requestPath
                    : "/api" + requestPath;
            case "repair" -> "/api/repair-service/v1" + requestPath;
            default -> throw new ResponseStatusException(
                    org.springframework.http.HttpStatus.NOT_FOUND, "Unknown API service");
        };
    }
}
