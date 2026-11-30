package com.expensio.backend.splits.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

public record CreateSplitGroupRequest(
        @NotBlank(message = "name is required")
        @Size(max = 100, message = "name must not exceed 100 characters")
        String name,

        @Size(max = 300, message = "description must not exceed 300 characters")
        String description,

        List<UUID> memberParticipantIds
) {
}
