package com.expensio.backend.splits.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record GroupSimplifyResponse(
        UUID groupId,
        List<SimplifiedTransferDto> suggestedTransfers,
        Instant calculatedAt
) {
}
