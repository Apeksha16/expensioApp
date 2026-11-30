package com.expensio.backend.splits.domain;

public enum SplitPaymentStatus {
    PENDING,
    CONFIRMED,
    DISPUTED,
    CANCELLED,
    EXPIRED,
    FORGIVEN,
    REVERSED
}
