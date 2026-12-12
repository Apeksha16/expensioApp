package com.expensio.backend.emis.dto;

import java.time.Instant;

public record EmiSummaryResponse(
        String month,
        long monthlyCommitmentMinor,
        long paidMinor,
        long dueMinor,
        long overdueMinor,
        int activePlanCount,
        int completedPlanCount,
        Instant serverTimestamp
) {
}
