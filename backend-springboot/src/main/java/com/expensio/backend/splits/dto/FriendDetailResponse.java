package com.expensio.backend.splits.dto;

import java.util.List;
import java.util.UUID;

public record FriendDetailResponse(
        UUID participantId,
        String displayName,
        String username,
        String avatarId,
        boolean isGuest,
        String relationshipStatus,
        boolean canSettle,
        long netMinor,
        FriendBalanceDirection direction,
        String currency,
        long directNetMinor,
        long pendingIncomingMinor,
        long pendingOutgoingMinor,
        List<FriendGroupBalanceDto> groupBreakdowns
) {
}
