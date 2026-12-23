package io.github.z0zero.ledgerx.payment;

import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import java.util.regex.Pattern;

/** Chosen by the client. Repeating a request with the same key never moves money twice. */
public record IdempotencyKey(String value) {

    static final String HEADER = "Idempotency-Key";

    private static final Pattern FORMAT = Pattern.compile("[A-Za-z0-9._:-]{8,80}");

    public static IdempotencyKey parse(String header) {
        if (header == null || !FORMAT.matcher(header).matches()) {
            throw new ApiException(
                    ErrorCode.IDEMPOTENCY_KEY_REQUIRED,
                    "Send an Idempotency-Key header with 8 to 80 letters, digits, dots, colons, hyphens or underscores.");
        }
        return new IdempotencyKey(header);
    }
}
