package com.expensio.backend.budgets.dto;

import java.util.List;

public record BudgetsMonthResponse(
        int month,
        int year,
        List<BudgetItemDto> budgets,
        OthersSummaryDto others,
        SourceSummaryDto incomeSummary,
        SourceSummaryDto cashSummary,
        CombinedBudgetOverviewDto combinedOverview
) {
}
