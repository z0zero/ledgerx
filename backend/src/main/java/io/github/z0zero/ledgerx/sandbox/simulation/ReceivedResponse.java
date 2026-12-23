package io.github.z0zero.ledgerx.sandbox.simulation;

import java.net.http.HttpResponse;
import java.util.List;
import org.jspecify.annotations.Nullable;

/**
 * A response as it arrived, with the headers that matter to a client of the API.
 *
 * @param body the exact text, null if there was none
 */
record ReceivedResponse(
        int status, List<HttpHeader> headers, @Nullable String body) {

    static ReceivedResponse of(HttpResponse<String> response) {
        return new ReceivedResponse(
                response.statusCode(),
                HttpHeader.sanitized(response.headers()),
                response.body().isEmpty() ? null : response.body());
    }
}
