package com.expensio.backend.emis.dto;

public record EmiPaymentResultDto(
        EmiPaymentDto payment,
        EmiPlanDto plan,
        EmiInstallmentDto installment
) {
}
