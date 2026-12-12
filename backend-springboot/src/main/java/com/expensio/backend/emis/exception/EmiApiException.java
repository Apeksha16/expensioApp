package com.expensio.backend.emis.exception;

import java.util.Map;

public class EmiApiException extends RuntimeException {

    private final EmiErrorCode errorCode;
    private final Map<String, String> fieldErrors;

    public EmiApiException(EmiErrorCode errorCode) {
        this(errorCode, errorCode.getDefaultMessage(), null);
    }

    public EmiApiException(EmiErrorCode errorCode, String message) {
        this(errorCode, message, null);
    }

    public EmiApiException(EmiErrorCode errorCode, String message, Map<String, String> fieldErrors) {
        super(message != null ? message : errorCode.getDefaultMessage());
        this.errorCode = errorCode;
        this.fieldErrors = fieldErrors;
    }

    public EmiErrorCode getErrorCode() { return errorCode; }
    public Map<String, String> getFieldErrors() { return fieldErrors; }
}
