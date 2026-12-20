package com.retailcare.gateway;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.yaml.snakeyaml.Yaml;

class ApiContractDocumentsTest {
    private final Path repo = moduleRoot().getParent().getParent();

    @Test
    void gatewaySalesAndInventoryContractsParseAndDeclareCanonicalRoutes() throws IOException {
        var gateway = read("docs/api/openapi/api-gateway.yaml");
        var sales = read("docs/api/openapi/sales-service.yaml");
        var inventory = read("backend/inventory-service/src/main/resources/openapi/inventory-api.yaml");
        var reservations = read("docs/api/openapi/inventory-reservation-api.yaml");

        assertThat(paths(gateway)).contains("/api/v1/inventory", "/api/v1/inventory/warehouses",
                "/api/v1/sales/orders", "/api/v1/sales/outbox/monitoring",
                "/api/v1/repair/service-requests");
        assertThat(paths(sales)).contains("/api/orders", "/api/outbox/monitoring",
                "/api/orders/{orderId}/inventory-operations", "/api/payment-cases/{caseId}/approval");
        assertThat(paths(inventory)).contains("/api/v1/inventory", "/api/v1/inventory/transactions",
                "/api/v1/warehouses");
        assertThat(paths(reservations)).contains("/api/inventory/reservations");
        for (var contract : new Map[] { gateway, sales, inventory, reservations }) {
            assertThat(contract.get("openapi")).isEqualTo("3.0.3");
            var components = (Map<?, ?>) contract.get("components");
            var schemas = (Map<?, ?>) components.get("schemas");
            assertThat(schemas.containsKey("ErrorResult")).isTrue();
        }
    }

    private Map<String, Object> read(String relativePath) throws IOException {
        try (var stream = Files.newInputStream(repo.resolve(relativePath))) {
            return new Yaml().load(stream);
        }
    }

    private java.util.Set<String> paths(Map<String, Object> contract) {
        return ((Map<?, ?>) contract.get("paths")).keySet().stream().map(String::valueOf)
                .collect(java.util.stream.Collectors.toSet());
    }

    private static Path moduleRoot() {
        try {
            return Path.of(ApiContractDocumentsTest.class.getProtectionDomain().getCodeSource()
                    .getLocation().toURI()).getParent().getParent();
        } catch (Exception exception) {
            throw new IllegalStateException("Cannot locate api-gateway module", exception);
        }
    }
}
