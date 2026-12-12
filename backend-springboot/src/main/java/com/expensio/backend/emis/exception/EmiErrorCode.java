package com.expensio.backend.emis.exception;

import org.springframework.http.HttpStatus;

public enum EmiErrorCode {
    EMI_NOT_FOUND(HttpStatus.NOT_FOUND, "EMI plan not found"),
    INSTALLMENT_NOT_FOUND(HttpStatus.NOT_FOUND, "EMI installment not found"),
    PAYMENT_NOT_FOUND(HttpStatus.NOT_FOUND, "EMI payment not found"),
    ALREADY_PAID(HttpStatus.CONFLICT, "Installment is already paid"),
    ALREADY_REVERSED(HttpStatus.CONFLICT, "EMI payment is already reversed"),
    ADVANCE_PAYMENT_NOT_ALLOWED(HttpStatus.UNPROCESSABLE_ENTITY, "Advance payment is not permitted for future installments"),
    SCHEDULE_CONFLICT(HttpStatus.CONFLICT, "Proposed schedule change conflicts with existing paid installments"),
    IDEMPOTENCY_CONFLICT(HttpStatus.CONFLICT, "Idempotency-Key was already used with a different payload"),
    VERSION_CONFLICT(HttpStatus.CONFLICT, "EMI plan was modified concurrently; refresh and retry"),
    INVALID_MONTH_FORMAT(HttpStatus.BAD_REQUEST, "Invalid month format; expected YYYY-MM"),
    INVALID_TIMEZONE(HttpStatus.UNPROCESSABLE_ENTITY, "Invalid IANA timezone"),
    VALIDATION_ERROR(HttpStatus.BAD_REQUEST, "Validation failed for request payload"),
    RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS, "Too many EMI requests");

    private final HttpStatus httpStatus;
    private final String defaultMessage;

    EmiErrorCode(HttpStatus httpStatus, String defaultMessage) {
        this.httpStatus = httpStatus;
        this.defaultMessage = defaultMessage;
    }

    public HttpStatus getHttpStatus() { return httpStatus; }
    public String getDefaultMessage() { return defaultMessage; }
}
