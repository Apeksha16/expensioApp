package com.expensio.backend.splits.dto;

import java.util.UUID;

public record GroupBalanceSummaryDto(
        UUID groupId,
        String groupName,
        long netMinor
) {
}
