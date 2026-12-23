package io.github.z0zero.ledgerx.sandbox.simulation;

import java.time.Instant;
import java.util.List;
import java.util.Objects;

/**
 * What the client saw during a run.
 *
 * @param releasedAt when the first request was released. All measured times count from this moment.
 * @param exchanges in the order of the plan
 */
record RequestLog(Instant releasedAt, List<Exchange> exchanges) {

    boolean hasUnanswered() {
        return exchanges.stream().anyMatch(exchange -> exchange.answer() == null);
    }

    /** Requests without an answer are missing, because only the answer carries the id. */
    List<String> requestIds() {
        return exchanges.stream()
                .map(Exchange::requestId)
                .filter(Objects::nonNull)
                .toList();
    }

    List<Interval> intervals() {
        return exchanges.stream().map(Exchange::interval).toList();
    }

    double durationMs() {
        return Milliseconds.of(
                intervals().stream().mapToLong(Interval::end).max().orElse(0));
    }
}
