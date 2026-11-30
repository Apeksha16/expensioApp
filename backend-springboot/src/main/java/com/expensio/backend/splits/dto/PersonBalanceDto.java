package com.expensio.backend.splits.dto;

import java.util.UUID;

public record PersonBalanceDto(
        UUID participantId,
        String displayName,
        boolean isGuest,
        long netMinor,
        long pendingIncomingMinor,
        long pendingOutgoingMinor
) {
}
