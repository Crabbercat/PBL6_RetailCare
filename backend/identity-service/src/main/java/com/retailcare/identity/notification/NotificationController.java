package com.retailcare.identity.notification;

import com.retailcare.identity.api.NotificationsApi;
import com.retailcare.identity.model.CreateNotificationRequest;
import com.retailcare.identity.model.Notification;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
public class NotificationController implements NotificationsApi {

    private final NotificationService notificationService;

    public NotificationController(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    @Override
    public ResponseEntity<Notification> createUserNotification(Integer userId, CreateNotificationRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(notificationService.create(userId, request));
    }

    @Override
    public ResponseEntity<Void> deleteNotification(Integer notificationId) {
        notificationService.delete(notificationId);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<List<Notification>> listUserNotifications(Integer userId) {
        return ResponseEntity.ok(notificationService.listByUser(userId));
    }

    @Override
    public ResponseEntity<Notification> markNotificationAsRead(Integer notificationId) {
        return ResponseEntity.ok(notificationService.markAsRead(notificationId));
    }
}
