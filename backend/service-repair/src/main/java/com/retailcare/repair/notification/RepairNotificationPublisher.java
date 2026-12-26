package com.retailcare.repair.notification;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.Map;

@Slf4j
@Component
public class RepairNotificationPublisher {
    private final RestClient client;
    private final boolean enabled;
    private final String token;

    public RepairNotificationPublisher(RestClient.Builder builder,
                                       @Value("${repair.notifications.url:}") String identityUrl,
                                       @Value("${repair.notifications.enabled:false}") boolean enabled,
                                       @Value("${repair.notifications.token:}") String token) {
        this.client = identityUrl == null || identityUrl.isBlank()
                ? builder.build()
                : builder.baseUrl(identityUrl.replaceAll("/+$", "")).build();
        this.enabled = enabled && identityUrl != null && !identityUrl.isBlank();
        this.token = token;
    }

    public void publish(Long userId, Long repairId, String status) {
        if (!enabled || userId == null) return;
        String message = switch (status) {
            case "COMPLETED" -> "Phiếu sửa chữa #" + repairId
                    + " đã sửa xong. Vui lòng đến cửa hàng để nhận lại máy.";
            case "HANDOVER_PENDING_CUSTOMER" -> "Phiếu sửa chữa #" + repairId
                    + " đã được kỹ thuật viên xác nhận bàn giao máy. Vui lòng xác nhận đã nhận máy trong vòng 24 giờ (quá 24 giờ hệ thống sẽ tự động xác nhận).";
            case "AUTO_RETURNED" -> "Phiếu sửa chữa #" + repairId
                    + " đã được hệ thống tự động xác nhận đã nhận máy sau 24 giờ kể từ khi kỹ thuật viên bàn giao.";
            default -> "Repair #" + repairId + " status " + status;
        };
        try {
            client.post().uri("/api/v1/users/{userId}/notifications", userId)
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("X-Internal-Notification-Token", token)
                    .body(Map.of(
                            "message", message,
                            "eventKey", "repair:" + repairId + ":" + status))
                    .retrieve().toBodilessEntity();
        } catch (RuntimeException exception) {
            log.warn("Could not publish repair notification repair_id={} user_id={}", repairId, userId, exception);
        }
    }
}
