package com.expensio.backend.emis.dto;

import com.expensio.backend.emis.domain.EmiPaymentMethod;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record RecordEmiPaymentRequest(
        @NotNull(message = "paymentMethod is required")
        EmiPaymentMethod paymentMethod,

        @Size(max = 300)
        String note
) {
}
