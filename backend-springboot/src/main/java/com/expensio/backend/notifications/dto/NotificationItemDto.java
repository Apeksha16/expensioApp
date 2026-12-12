package com.expensio.backend.notifications.dto;

import java.time.Instant;
import java.util.UUID;

public record NotificationItemDto(
        UUID id,
        String type,
        String title,
        String body,
        String data,
        Instant readAt,
        Instant createdAt
) {
}
