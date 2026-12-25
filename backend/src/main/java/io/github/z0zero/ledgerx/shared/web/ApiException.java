package io.github.z0zero.ledgerx.shared.web;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;

/** A failure with a defined answer in the API contract. Rolls back the surrounding transaction. */
public class ApiException extends RuntimeException {

    private final ErrorCode code;
    private final Map<String, Object> properties = new LinkedHashMap<>();
    private Duration retryAfter;

    public ApiException(ErrorCode code, String detail) {
        super(detail);
        this.code = code;
    }

    /** Adds an extension member to the problem response. */
    public ApiException with(String property, Object value) {
        properties.put(property, value);
        return this;
    }

    public ApiException retryAfter(Duration delay) {
        this.retryAfter = delay;
        return this;
    }

    public ErrorCode code() {
        return code;
    }

    public Map<String, Object> properties() {
        return Map.copyOf(properties);
    }

    public Duration retryAfter() {
        return retryAfter;
    }
}
