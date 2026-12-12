package com.expensio.backend.emis.dto;

import jakarta.validation.constraints.Size;

public record ReverseEmiPaymentRequest(
        @Size(max = 300)
        String reason
) {
}
