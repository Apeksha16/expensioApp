package com.expensio.backend.notifications.dto;

import java.util.List;

public record NotificationPageDto(
        List<NotificationItemDto> items,
        String nextCursor,
        boolean hasMore,
        long unreadCount
) {
}
