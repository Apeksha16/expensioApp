package com.expensio.backend.emis.dto;

import com.expensio.backend.emis.domain.EmiPlanStatus;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record EmiPlanDto(
        UUID id,
        String title,
        String category,
        String icon,
        String lenderLabel,
        String notes,
        Long monthlyAmountMinor,
        String currency,
        short dueDay,
        int totalMonths,
        String firstInstallmentMonth,
        String lastInstallmentMonth,
        String timezone,
        EmiPlanStatus status,
        int historicalPaidCount,
        int paidCount,
        int remainingCount,
        LocalDate nextDueDate,
        Long version,
        Instant createdAt,
        Instant updatedAt
) {
}
