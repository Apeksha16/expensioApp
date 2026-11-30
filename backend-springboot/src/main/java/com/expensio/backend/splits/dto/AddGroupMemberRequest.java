package com.expensio.backend.splits.dto;

import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record AddGroupMemberRequest(
        @NotNull(message = "participantId is required")
        UUID participantId
) {
}
