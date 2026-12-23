package io.github.z0zero.ledgerx.sandbox.simulation;

import java.net.http.HttpRequest;
import java.util.List;
import org.jspecify.annotations.Nullable;

/**
 * A request as it was sent, without its access token.
 *
 * @param body the exact text, null if there was none
 */
record SentRequest(
        String method,
        String path,
        List<HttpHeader> headers,
        @Nullable String body) {

    static SentRequest of(HttpRequest request, @Nullable String body) {
        return new SentRequest(
                request.method(), request.uri().getRawPath(), HttpHeader.sanitized(request.headers()), body);
    }
}
