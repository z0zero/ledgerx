package io.github.z0zero.ledgerx.sandbox.simulation;

import java.util.Collection;

/** From sending a request to receiving its answer, in nanoseconds since the first request of the run was released. */
record Interval(long start, long end) {

    /** The largest number of intervals that share a moment. Intervals that only touch each other do not overlap. */
    static int peakOverlap(Collection<Interval> intervals) {
        return intervals.stream()
                // The number of open intervals only grows when one of them starts, so other moments need no look.
                .mapToInt(interval -> (int) intervals.stream()
                        .filter(other -> other.contains(interval.start()))
                        .count())
                .max()
                .orElse(0);
    }

    private boolean contains(long moment) {
        return start <= moment && moment < end;
    }

    long duration() {
        return end - start;
    }
}
