package com.retailcare.identity.notification;

import com.retailcare.identity.role.ResourceNotFoundException;
import com.retailcare.identity.user.UserEntity;
import com.retailcare.identity.user.UserRepository;
import com.retailcare.identity.model.CreateNotificationRequest;
import com.retailcare.identity.model.Notification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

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
        return toModel(notificationRepository.save(new NotificationEntity(user, request.getMessage())));
    }

    @Transactional
    public Notification markAsRead(Integer notificationId) {
        NotificationEntity notification = notificationRepository.findById(notificationId)
                .orElseThrow(() -> new ResourceNotFoundException("Notification not found"));
        notification.markRead();
        return toModel(notification);
    }

    @Transactional
    public void delete(Integer notificationId) {
        if (!notificationRepository.existsById(notificationId)) {
            throw new ResourceNotFoundException("Notification not found");
        }
        notificationRepository.deleteById(notificationId);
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
}
