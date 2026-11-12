package com.retailcare.identity.notification;

import com.retailcare.identity.api.NotificationsApi;
import com.retailcare.identity.model.CreateNotificationRequest;
import com.retailcare.identity.model.Notification;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;
import jakarta.servlet.http.HttpServletRequest;

import java.util.List;

@RestController
public class NotificationController implements NotificationsApi {

    private final NotificationService notificationService;
    private final HttpServletRequest request;

    public NotificationController(NotificationService notificationService, HttpServletRequest request) {
        this.notificationService = notificationService;
        this.request = request;
    }

    @Override
    public ResponseEntity<Notification> createUserNotification(Integer userId, CreateNotificationRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(notificationService.create(userId, request));
    }

    @Override
    public ResponseEntity<Void> deleteNotification(Integer notificationId) {
        notificationService.delete(notificationId, actorUserId(), isAdministrator());
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<List<Notification>> listUserNotifications(Integer userId) {
        return ResponseEntity.ok(notificationService.listByUser(userId));
    }

    @Override
    public ResponseEntity<Notification> markNotificationAsRead(Integer notificationId) {
        return ResponseEntity.ok(notificationService.markAsRead(notificationId, actorUserId(), isAdministrator()));
    }

    private Integer actorUserId() { return (Integer) request.getAttribute("userId"); }
    private boolean isAdministrator() { return Integer.valueOf(1).equals(request.getAttribute("roleId")); }
}
