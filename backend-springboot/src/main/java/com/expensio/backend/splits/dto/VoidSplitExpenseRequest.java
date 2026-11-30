package com.expensio.backend.splits.dto;

import jakarta.validation.constraints.Size;

public record VoidSplitExpenseRequest(
        @Size(max = 300)
        String reason
) {
}
