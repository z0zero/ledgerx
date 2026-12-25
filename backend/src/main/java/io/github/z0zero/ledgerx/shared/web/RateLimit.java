package io.github.z0zero.ledgerx.shared.web;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayDeque;
import java.util.Deque;

/**
 * Allows a number of events within any period of the given length. Remembers when each of them happened, so the limit is
 * exact and the memory it takes is bounded by the limit itself.
 */
public final class RateLimit {

    private final int limit;
    private final Duration period;
    private final Deque<Instant> events = new ArrayDeque<>();

    public RateLimit(int limit, Duration period) {
        this.limit = limit;
        this.period = period;
    }

    /**
     * Counts an event that happens now.
     *
     * @param refusal explains to the client why the limit was reached
     */
    public synchronized void acquire(Instant now, String refusal) {
        while (!events.isEmpty() && !events.getFirst().plus(period).isAfter(now)) {
            events.removeFirst();
        }
        if (events.size() >= limit) {
            throw new ApiException(ErrorCode.RATE_LIMITED, refusal)
                    .retryAfter(
                            wholeSeconds(Duration.between(now, events.getFirst().plus(period))));
        }
        events.addLast(now);
    }

    /** Takes back an event that turned out not to count. */
    public synchronized void release(Instant event) {
        events.removeLastOccurrence(event);
    }

    /** Whether nothing would be lost by forgetting this object. */
    public synchronized boolean isUnused() {
        return events.isEmpty();
    }

    /** Rounded up, because a client that comes back a moment too early is refused again. */
    private static Duration wholeSeconds(Duration wait) {
        return wait.plusNanos(999_999_999).truncatedTo(ChronoUnit.SECONDS);
    }
}
