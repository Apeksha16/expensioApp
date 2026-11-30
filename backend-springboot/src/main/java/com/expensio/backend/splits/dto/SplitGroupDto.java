package com.expensio.backend.splits.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record SplitGroupDto(
        UUID id,
        String name,
        String description,
        UUID createdByUserId,
        List<SplitGroupMemberDto> members,
        Instant createdAt
) {
}
