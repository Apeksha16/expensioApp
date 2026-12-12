package com.expensio.backend.friends.dto;

import com.expensio.backend.friends.domain.FriendshipStatus;
import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.time.Instant;
import java.util.UUID;

public record FriendshipResponseDto(
        UUID friendshipId,
        FriendshipStatus status,
        FriendshipDirection direction,
        Instant createdAt,
        Instant acceptedAt,
        @JsonProperty("person")
        @JsonAlias({"participant", "person"})
        ParticipantSummaryDto person
) {
    public ParticipantSummaryDto participant() {
        return person;
    }
}
