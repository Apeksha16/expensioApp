package com.expensio.backend.expenses.dto;

import java.util.List;

public record ExpenseListResponse(
        String month,
        List<ExpenseItemDto> items,
        String nextCursor,
        boolean hasMore
) {
}
