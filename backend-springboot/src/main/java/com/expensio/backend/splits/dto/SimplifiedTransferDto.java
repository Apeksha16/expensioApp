package com.expensio.backend.splits.dto;

import java.util.UUID;

public record SimplifiedTransferDto(
        UUID fromParticipantId,
        String fromName,
        UUID toParticipantId,
        String toName,
        long amountMinor
) {
}
