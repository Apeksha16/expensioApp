package com.expensio.backend.expenses.dto;

import com.expensio.backend.expenses.domain.ParticipantRole;
import com.expensio.backend.expenses.domain.SettlementStatus;

import java.util.UUID;

public record ExpenseParticipantDto(
        UUID userId,
        String displayName,
        Long shareMinor,
        ParticipantRole role,
        SettlementStatus settlementStatus
) {
}
