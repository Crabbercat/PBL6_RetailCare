package com.retailcare.identity.notification;

import com.retailcare.identity.role.ResourceNotFoundException;
import com.retailcare.identity.user.UserEntity;
import com.retailcare.identity.user.UserRepository;
import com.retailcare.identity.model.CreateNotificationRequest;
import com.retailcare.identity.model.Notification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.ZoneOffset;
import java.util.List;

@Service
public class NotificationService {

    private final NotificationRepository notificationRepository;
    private final UserRepository userRepository;

    public NotificationService(NotificationRepository notificationRepository, UserRepository userRepository) {
        this.notificationRepository = notificationRepository;
        this.userRepository = userRepository;
    }

    @Transactional(readOnly = true)
    public List<Notification> listByUser(Integer userId) {
        ensureUserExists(userId);
        return notificationRepository.findByUserUserIdOrderByCreatedAtDesc(userId).stream()
                .map(this::toModel)
                .toList();
    }

    @Transactional
    public Notification create(Integer userId, CreateNotificationRequest request) {
        UserEntity user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        if (request == null || request.getMessage() == null || request.getMessage().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Notification message is required");
        }
        String eventKey = normalizeEventKey(request.getEventKey());
        if (eventKey != null) {
            NotificationEntity existing = notificationRepository.findByUserUserIdAndEventKey(userId, eventKey).orElse(null);
            if (existing != null) return toModel(existing);
        }
        return toModel(notificationRepository.save(new NotificationEntity(user, request.getMessage().trim(), eventKey)));
    }

    @Transactional
    public Notification markAsRead(Integer notificationId, Integer actorUserId, boolean administrator) {
        NotificationEntity notification = notificationRepository.findById(notificationId)
                .orElseThrow(() -> new ResourceNotFoundException("Notification not found"));
        requireOwner(notification, actorUserId, administrator);
        notification.markRead();
        return toModel(notification);
    }

    @Transactional
    public void delete(Integer notificationId, Integer actorUserId, boolean administrator) {
        NotificationEntity notification = notificationRepository.findById(notificationId)
                .orElseThrow(() -> new ResourceNotFoundException("Notification not found"));
        requireOwner(notification, actorUserId, administrator);
        notificationRepository.delete(notification);
    }

    private void ensureUserExists(Integer userId) {
        if (!userRepository.existsById(userId)) {
            throw new ResourceNotFoundException("User not found");
        }
    }

    private Notification toModel(NotificationEntity notification) {
        return new Notification(
                notification.getNotificationId(),
                notification.getUser().getUserId(),
                notification.getMessage(),
                notification.isRead(),
                notification.getCreatedAt().atOffset(ZoneOffset.UTC));
    }

    private void requireOwner(NotificationEntity notification, Integer actorUserId, boolean administrator) {
        if (!administrator && (actorUserId == null || !actorUserId.equals(notification.getUser().getUserId()))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Notification belongs to another user");
        }
    }

    private String normalizeEventKey(String eventKey) {
        if (eventKey == null || eventKey.isBlank()) return null;
        String normalized = eventKey.trim();
        if (normalized.length() > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "eventKey is too long");
        }
        return normalized;
    }
}
