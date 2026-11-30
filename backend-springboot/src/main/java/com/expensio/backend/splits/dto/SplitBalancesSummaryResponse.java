package com.expensio.backend.splits.dto;

import java.time.Instant;
import java.util.List;

public record SplitBalancesSummaryResponse(
        long youOweMinor,
        long owedToYouMinor,
        long netMinor,
        long pendingIncomingMinor,
        long pendingOutgoingMinor,
        Instant calculatedAt,
        List<PersonBalanceDto> people,
        List<GroupBalanceSummaryDto> groups
) {
}
