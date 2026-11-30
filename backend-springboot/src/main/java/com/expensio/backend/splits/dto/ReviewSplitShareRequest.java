package com.expensio.backend.splits.dto;

import com.expensio.backend.splits.domain.ShareReviewStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record ReviewSplitShareRequest(
        @NotNull(message = "status is required")
        ShareReviewStatus status,

        @Size(max = 300)
        String flagReason
) {
}
