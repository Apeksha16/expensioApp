package com.expensio.backend.subscriptions.exception;

import java.util.Map;

public class SubscriptionApiException extends RuntimeException {

    private final SubscriptionErrorCode errorCode;
    private final Map<String, String> fieldErrors;

    public SubscriptionApiException(SubscriptionErrorCode errorCode) {
        this(errorCode, errorCode.getDefaultMessage(), null);
    }

    public SubscriptionApiException(SubscriptionErrorCode errorCode, String message) {
        this(errorCode, message, null);
    }

    public SubscriptionApiException(SubscriptionErrorCode errorCode, String message, Map<String, String> fieldErrors) {
        super(message != null ? message : errorCode.getDefaultMessage());
        this.errorCode = errorCode;
        this.fieldErrors = fieldErrors;
    }

    public SubscriptionErrorCode getErrorCode() { return errorCode; }
    public Map<String, String> getFieldErrors() { return fieldErrors; }
}
