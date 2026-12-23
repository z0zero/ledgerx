package io.github.z0zero.ledgerx.sandbox.simulation;

import org.jspecify.annotations.Nullable;

/**
 * What the client knows about one request after it ended.
 *
 * @param answer null if none arrived, so nobody can tell what happened to the request
 */
record Exchange(
        PlannedRequest planned,
        SentRequest request,
        @Nullable Answer answer,
        Interval interval) {

    @Nullable
    String idempotencyKey() {
        return HttpHeader.valueOf(HttpHeader.IDEMPOTENCY_KEY, request.headers());
    }

    @Nullable
    String requestId() {
        return answer == null
                ? null
                : HttpHeader.valueOf(HttpHeader.REQUEST_ID, answer.response().headers());
    }
}
