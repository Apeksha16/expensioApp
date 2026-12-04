package com.expensio.backend.friends.dto;

import java.time.Instant;
import java.util.UUID;

public record GuestSummaryDto(
        UUID id,
        String displayName,
        String username,
        String avatarId,
        boolean isGuest,
        Instant createdAt,
        UUID friendshipId
) {
    /** Backward-compatible constructor used by older call sites/tests. */
    public GuestSummaryDto(
            UUID id,
            String displayName,
            String username,
            String avatarId,
            boolean isGuest,
            Instant createdAt) {
        this(id, displayName, username, avatarId, isGuest, createdAt, null);
    }
}
