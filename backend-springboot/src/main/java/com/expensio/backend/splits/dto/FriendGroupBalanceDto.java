package com.expensio.backend.splits.dto;

import java.util.UUID;

public record FriendGroupBalanceDto(
        UUID groupId,
        String groupName,
        long netMinor,
        FriendBalanceDirection direction
) {
}
