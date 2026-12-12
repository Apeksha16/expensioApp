package com.expensio.backend.emis.dto;

import com.expensio.backend.emis.domain.InstallmentStatus;

import java.time.LocalDate;
import java.util.UUID;

public record EmiInstallmentDto(
        UUID id,
        UUID emiId,
        int sequenceNumber,
        String installmentMonth,
        LocalDate dueDate,
        Long expectedAmountMinor,
        InstallmentStatus status,
        UUID activePaymentId
) {
}
