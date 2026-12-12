package com.expensio.backend.notifications.service;

import com.expensio.backend.exception.ResourceNotFoundException;
import com.expensio.backend.notifications.domain.UserNotification;
import com.expensio.backend.notifications.dto.NotificationItemDto;
import com.expensio.backend.notifications.dto.NotificationPageDto;
import com.expensio.backend.notifications.repository.NotificationRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.UUID;

@Service
public class NotificationService {

    private static final int DEFAULT_LIMIT = 20;
    private static final int MAX_LIMIT = 50;

    private final NotificationRepository notificationRepository;
    private final Clock clock;

    public NotificationService(NotificationRepository notificationRepository, Clock clock) {
        this.notificationRepository = notificationRepository;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Transactional
    public UserNotification create(UUID userId, String type, String title, String body, String dataJson) {
        UserNotification saved = notificationRepository.save(new UserNotification(
                userId,
                type,
                title,
                body,
                dataJson,
                Instant.now(clock)
        ));
        return saved;
    }

    @Transactional(readOnly = true)
    public NotificationPageDto list(UUID userId, String cursor, Integer limitParam) {
        int limit = resolveLimit(limitParam);
        List<UserNotification> fetched;
        if (cursor == null || cursor.isBlank()) {
            fetched = notificationRepository.findFirstPage(userId, PageRequest.of(0, limit + 1));
        } else {
            Cursor decoded = decode(cursor);
            fetched = notificationRepository.findAfterCursor(userId, decoded.createdAt(), decoded.id(), PageRequest.of(0, limit + 1));
        }
        boolean hasMore = fetched.size() > limit;
        List<UserNotification> page = hasMore ? fetched.subList(0, limit) : fetched;
        String next = hasMore && !page.isEmpty() ? encode(page.get(page.size() - 1)) : null;
        long unread = notificationRepository.countByUserIdAndReadAtIsNull(userId);
        return new NotificationPageDto(page.stream().map(NotificationService::toDto).toList(), next, hasMore, unread);
    }

    @Transactional(readOnly = true)
    public long unreadCount(UUID userId) {
        return notificationRepository.countByUserIdAndReadAtIsNull(userId);
    }

    @Transactional
    public NotificationItemDto markRead(UUID userId, UUID notificationId) {
        UserNotification notification = notificationRepository.findByIdAndUserId(notificationId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Notification not found"));
        if (notification.getReadAt() == null) {
            notification.setReadAt(Instant.now(clock));
            notificationRepository.save(notification);
        }
        return toDto(notification);
    }

    @Transactional
    public int markAllRead(UUID userId) {
        return notificationRepository.markAllRead(userId, Instant.now(clock));
    }

    private static int resolveLimit(Integer limitParam) {
        if (limitParam == null || limitParam < 1) {
            return DEFAULT_LIMIT;
        }
        return Math.min(limitParam, MAX_LIMIT);
    }

    static NotificationItemDto toDto(UserNotification notification) {
        return new NotificationItemDto(
                notification.getId(),
                notification.getType(),
                notification.getTitle(),
                notification.getBody(),
                notification.getData(),
                notification.getReadAt(),
                notification.getCreatedAt()
        );
    }

    private static String encode(UserNotification notification) {
        String raw = notification.getCreatedAt().toEpochMilli() + "|" + notification.getId();
        return Base64.getUrlEncoder().withoutPadding().encodeToString(raw.getBytes(StandardCharsets.UTF_8));
    }

    private static Cursor decode(String cursor) {
        try {
            String raw = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8);
            int split = raw.indexOf('|');
            Instant createdAt = Instant.ofEpochMilli(Long.parseLong(raw.substring(0, split)));
            UUID id = UUID.fromString(raw.substring(split + 1));
            return new Cursor(createdAt, id);
        } catch (RuntimeException ex) {
            throw new ResourceNotFoundException("Notification page cursor is not valid");
        }
    }

    private record Cursor(Instant createdAt, UUID id) {
    }
}
