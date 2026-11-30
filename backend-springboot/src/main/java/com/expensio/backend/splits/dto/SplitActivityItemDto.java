package com.expensio.backend.splits.dto;

import java.time.Instant;
import java.util.UUID;

public record SplitActivityItemDto(
        UUID id,
        String aggregateType,
        UUID aggregateId,
        UUID actorUserId,
        String action,
        String detailsJson,
        Instant createdAt
) {
}
