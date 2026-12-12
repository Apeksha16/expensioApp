package com.expensio.backend.subscriptions.exception;

import org.springframework.http.HttpStatus;

public enum SubscriptionErrorCode {
    SUBSCRIPTION_NOT_FOUND(HttpStatus.NOT_FOUND, "Subscription plan not found"),
    PAYMENT_NOT_FOUND(HttpStatus.NOT_FOUND, "Subscription payment not found"),
    ALREADY_PAID(HttpStatus.CONFLICT, "Subscription is already paid for this billing month"),
    ALREADY_VOIDED(HttpStatus.CONFLICT, "Subscription payment is already voided"),
    IDEMPOTENCY_CONFLICT(HttpStatus.CONFLICT, "Idempotency-Key was already used with a different payload"),
    VERSION_CONFLICT(HttpStatus.CONFLICT, "Subscription plan was modified concurrently; refresh and retry"),
    INVALID_BILLING_MONTH(HttpStatus.BAD_REQUEST, "Invalid billingMonth; expected YYYY-MM"),
    HISTORICAL_MONTH_NOT_ALLOWED(HttpStatus.UNPROCESSABLE_ENTITY, "Recording payments for non-current months is disabled"),
    INVALID_TIMEZONE(HttpStatus.UNPROCESSABLE_ENTITY, "Invalid IANA billingTimezone"),
    VALIDATION_ERROR(HttpStatus.BAD_REQUEST, "Validation failed for request payload"),
    RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS, "Too many subscription requests");

    private final HttpStatus httpStatus;
    private final String defaultMessage;

    SubscriptionErrorCode(HttpStatus httpStatus, String defaultMessage) {
        this.httpStatus = httpStatus;
        this.defaultMessage = defaultMessage;
    }

    public HttpStatus getHttpStatus() { return httpStatus; }
    public String getDefaultMessage() { return defaultMessage; }
}
