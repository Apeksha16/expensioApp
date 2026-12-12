package com.expensio.backend.common.service;

import com.google.i18n.phonenumbers.NumberParseException;
import com.google.i18n.phonenumbers.PhoneNumberUtil;
import com.google.i18n.phonenumbers.Phonenumber.PhoneNumber;
import org.springframework.stereotype.Service;

import java.util.Locale;
import java.util.Map;

@Service
public class PhoneNormalizationService {

    private final PhoneNumberUtil phoneUtil = PhoneNumberUtil.getInstance();

    /** Dial-code → ISO region when clients send "+91" instead of "IN". */
    private static final Map<String, String> DIAL_TO_REGION = Map.of(
            "91", "IN",
            "1", "US",
            "44", "GB",
            "971", "AE",
            "65", "SG"
    );

    /**
     * Normalizes a phone number to standard international E.164 format (e.g. +919876543210).
     * Accepts ISO regions ("IN") or dial codes ("+91"). Defaults to "IN".
     */
    public String normalizeToE164(String rawPhone, String defaultRegion) {
        if (rawPhone == null || rawPhone.isBlank()) {
            throw new IllegalArgumentException("Phone number must not be null or blank");
        }
        String region = resolveRegion(defaultRegion);
        try {
            PhoneNumber parsedNumber = phoneUtil.parse(rawPhone.trim(), region);
            if (!phoneUtil.isValidNumber(parsedNumber)) {
                throw new IllegalArgumentException("Invalid phone number: " + rawPhone);
            }
            return phoneUtil.format(parsedNumber, PhoneNumberUtil.PhoneNumberFormat.E164);
        } catch (NumberParseException e) {
            throw new IllegalArgumentException("Cannot parse phone number: " + rawPhone + " (" + e.getMessage() + ")", e);
        }
    }

    public boolean isValid(String rawPhone, String defaultRegion) {
        try {
            normalizeToE164(rawPhone, defaultRegion);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private String resolveRegion(String defaultRegion) {
        if (defaultRegion == null || defaultRegion.isBlank()) {
            return "IN";
        }
        String trimmed = defaultRegion.trim();
        // Already an ISO region code (IN, US, …)
        if (trimmed.matches("(?i)^[A-Z]{2}$")) {
            return trimmed.toUpperCase(Locale.ROOT);
        }
        String digits = trimmed.replaceAll("\\D", "");
        if (!digits.isEmpty()) {
            String mapped = DIAL_TO_REGION.get(digits);
            if (mapped != null) {
                return mapped;
            }
        }
        return "IN";
    }
}
