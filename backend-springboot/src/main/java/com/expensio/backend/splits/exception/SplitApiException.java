package com.expensio.backend.splits.exception;

import java.util.Map;

public class SplitApiException extends RuntimeException {

    private final SplitErrorCode errorCode;
    private final Map<String, String> fieldErrors;

    public SplitApiException(SplitErrorCode errorCode) {
        this(errorCode, errorCode.getDefaultMessage(), null);
    }

    public SplitApiException(SplitErrorCode errorCode, String message) {
        this(errorCode, message, null);
    }

    public SplitApiException(SplitErrorCode errorCode, String message, Map<String, String> fieldErrors) {
        super(message != null ? message : errorCode.getDefaultMessage());
        this.errorCode = errorCode;
        this.fieldErrors = fieldErrors;
    }

    public SplitErrorCode getErrorCode() { return errorCode; }
    public Map<String, String> getFieldErrors() { return fieldErrors; }
}
