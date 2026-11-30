package com.expensio.backend.splits.dto;

import com.expensio.backend.splits.domain.GroupMemberRole;

import java.time.Instant;
import java.util.UUID;

public record SplitGroupMemberDto(
        UUID participantId,
        String displayName,
        boolean isGuest,
        GroupMemberRole role,
        Instant joinedAt
) {
}
