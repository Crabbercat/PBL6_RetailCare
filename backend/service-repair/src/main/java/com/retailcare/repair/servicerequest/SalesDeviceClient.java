package com.retailcare.repair.servicerequest;

import com.retailcare.repair.common.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import java.net.http.HttpClient;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Objects;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

@Component
public class SalesDeviceClient {
    private final RestClient client;

    public SalesDeviceClient(RestClient.Builder builder,
            @Value("${repair.sales.url:http://localhost:8084}") String url) {
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(2)).build());
        factory.setReadTimeout(Duration.ofSeconds(5));
        client = builder.baseUrl(url).requestFactory(factory).defaultRequest(spec -> {
            if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes) {
                spec.headers(headers -> copyIdentityHeaders(attributes.getRequest(), headers));
            }
        }).build();
    }

    public VerifiedDevice verify(Long unitId, String serialNumber, Long customerId, Long variantId) {
        String normalizedSerial = serialNumber == null ? null : serialNumber.trim();
        if (unitId == null && (normalizedSerial == null || normalizedSerial.isEmpty())) {
            throw ApiException.validation("Either unit_id or serial_number is required", "unit_id");
        }
        if (serialNumber != null && normalizedSerial.isEmpty()) {
            throw ApiException.validation("serial_number must not be blank", "serial_number");
        }

        Device device;
        try {
            device = unitId == null
                    ? client.get().uri("/api/product-units/{serialNumber}", normalizedSerial)
                            .retrieve().body(Device.class)
                    : client.get().uri("/api/product-units/by-id/{id}", unitId)
                            .retrieve().body(Device.class);
        } catch (HttpClientErrorException.Forbidden denied) {
            throw ApiException.forbidden("Device access denied");
        } catch (HttpClientErrorException.NotFound missing) {
            throw ApiException.notFound("Sold device does not exist");
        }
        if (device == null || device.unitId() == null || device.serialNumber() == null
                || device.serialNumber().isBlank()
                || (unitId != null && !Objects.equals(unitId, device.unitId()))) {
            throw new IllegalStateException("Sales returned an invalid device response");
        }
        if (normalizedSerial != null && !normalizedSerial.equals(device.serialNumber())) {
            throw ApiException.validation("Serial number does not match the device", "serial_number");
        }
        if (!Objects.equals(customerId, device.customerId())) {
            throw ApiException.forbidden("Device does not belong to this customer");
        }
        if (!Objects.equals(variantId, device.variantId())) {
            throw ApiException.validation("Device variant does not match", "variant_id");
        }

        Warranty warranty = null;
        try {
            warranty = client.get().uri("/api/product-units/{serialNumber}/warranty", device.serialNumber())
                    .retrieve().body(Warranty.class);
        } catch (HttpClientErrorException.NotFound missing) {
            // A registered device without a warranty can still be accepted as out of warranty.
        }
        if (warranty != null && !Objects.equals(device.unitId(), warranty.unitId())) {
            throw new IllegalStateException("Sales returned a warranty for a different device");
        }
        boolean covered = warranty != null
                && "ACTIVE".equalsIgnoreCase(warranty.status())
                && (warranty.startDate() == null || !warranty.startDate().isAfter(LocalDateTime.now()))
                && (warranty.endDate() == null || warranty.endDate().isAfter(LocalDateTime.now()));
        String warrantyStatus = warranty == null || warranty.status() == null
                ? "NONE"
                : warranty.status().toUpperCase(java.util.Locale.ROOT);
        return new VerifiedDevice(device.unitId(), device.serialNumber(), warrantyStatus, covered);
    }

    /** Confirms the customer id belongs to the authenticated Gateway principal. */
    public void requireCustomerOwnership(Long customerId) {
        var attributes = RequestContextHolder.getRequestAttributes();
        if (!(attributes instanceof ServletRequestAttributes servletAttributes)) return;
        var request = servletAttributes.getRequest();
        String userId = request.getHeader("X-RetailCare-User-Id");
        String roleId = request.getHeader("X-RetailCare-Role-Id");
        if (userId == null || roleId == null || !"4".equals(roleId)) return;
        try {
            client.get().uri("/api/customers/{customerId}", customerId)
                    .retrieve().toBodilessEntity();
        } catch (HttpClientErrorException.Forbidden denied) {
            throw ApiException.forbidden("Không có quyền truy cập dữ liệu của khách hàng khác");
        } catch (HttpClientErrorException.NotFound missing) {
            throw ApiException.notFound("Không tìm thấy khách hàng");
        }
    }

    private static void copyIdentityHeaders(jakarta.servlet.http.HttpServletRequest request,
                                            org.springframework.http.HttpHeaders headers) {
        String userId = request.getHeader("X-RetailCare-User-Id");
        String roleId = request.getHeader("X-RetailCare-Role-Id");
        if (userId != null) headers.set("X-RetailCare-User-Id", userId);
        if (roleId != null) headers.set("X-RetailCare-Role-Id", roleId);
    }

    public record Device(Long unitId, Long customerId, Long variantId, String serialNumber) {}

    public record Warranty(
            Long warrantyId,
            Long unitId,
            String type,
            LocalDateTime startDate,
            LocalDateTime endDate,
            String status) {}

    public record VerifiedDevice(
            Long unitId,
            String serialNumber,
            String warrantyStatus,
            boolean warrantyCovered) {}
}
