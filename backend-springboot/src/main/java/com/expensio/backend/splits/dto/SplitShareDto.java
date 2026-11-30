package com.expensio.backend.splits.dto;

import com.expensio.backend.splits.domain.ShareReviewStatus;

import java.util.UUID;

public record SplitShareDto(
        UUID participantId,
        String displayName,
        boolean isGuest,
        Long shareMinor,
        Integer percentageBps,
        Integer weight,
        ShareReviewStatus reviewStatus,
        String flagReason
) {
}
