package io.github.z0zero.ledgerx.sandbox.simulation;

import java.util.List;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpHeaders;

/** A header as a run shows and stores it. */
record HttpHeader(String name, String value) {

    static final String IDEMPOTENCY_KEY = "Idempotency-Key";
    static final String IDEMPOTENCY_REPLAYED = "Idempotency-Replayed";
    static final String REQUEST_ID = "X-Request-Id";
    static final String SANDBOX_FAULT = "X-Sandbox-Fault";

    private static final String MASKED_TOKEN = "Bearer ••••••";

    /** Names what may be shown instead of what has to be hidden, so a cookie or an unknown secret never gets through. */
    private static final List<String> SHOWN = List.of(
            HttpHeaders.AUTHORIZATION,
            HttpHeaders.CONTENT_TYPE,
            HttpHeaders.LOCATION,
            HttpHeaders.RETRY_AFTER,
            HttpHeaders.WWW_AUTHENTICATE,
            IDEMPOTENCY_KEY,
            IDEMPOTENCY_REPLAYED,
            REQUEST_ID,
            SANDBOX_FAULT);

    static List<HttpHeader> sanitized(java.net.http.HttpHeaders headers) {
        return SHOWN.stream()
                .flatMap(name -> headers.allValues(name).stream()
                        .map(value ->
                                new HttpHeader(name, name.equals(HttpHeaders.AUTHORIZATION) ? MASKED_TOKEN : value)))
                .toList();
    }

    static @Nullable String valueOf(String name, List<HttpHeader> headers) {
        return headers.stream()
                .filter(header -> header.name().equals(name))
                .map(HttpHeader::value)
                .findFirst()
                .orElse(null);
    }
}
