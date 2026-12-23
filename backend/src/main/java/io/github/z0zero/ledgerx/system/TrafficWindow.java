package io.github.z0zero.ledgerx.system;

import io.github.z0zero.ledgerx.system.SystemMetrics.LatencyMetrics;
import io.github.z0zero.ledgerx.system.SystemMetrics.TrafficMetrics;
import io.github.z0zero.ledgerx.system.SystemMetrics.TrafficSample;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.HdrHistogram.Histogram;
import org.springframework.boot.web.server.context.WebServerInitializedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * The API requests of the last five minutes. Every number comes from the same buckets and is read under the same lock, so
 * the count, the rate, the percentiles, the errors and the series always agree with each other.
 */
@Component
class TrafficWindow {

    static final int BUCKETS = 60;
    static final int BUCKET_SECONDS = 5;

    /** Keeps every latency within one percent of the measured value, at a few kilobytes per bucket. */
    private static final int SIGNIFICANT_DIGITS = 2;

    private final Clock clock;
    private final Bucket[] buckets = new Bucket[BUCKETS];
    private Instant observingSince;

    TrafficWindow(Clock clock) {
        this.clock = clock;
        this.observingSince = clock.instant();
    }

    /** This object exists seconds before the server accepts requests. That time must not count as time without traffic. */
    @EventListener(WebServerInitializedEvent.class)
    synchronized void startObserving() {
        observingSince = clock.instant();
    }

    synchronized Instant observingSince() {
        return observingSince;
    }

    synchronized void record(Duration latency, RequestResult result) {
        long interval = intervalOf(clock.instant());
        Bucket bucket = bucketOf(interval);
        bucket.tally().add(latency, result);
        buckets[slotOf(interval)] = bucket;
    }

    synchronized TrafficMetrics read() {
        Instant now = clock.instant();
        long newest = intervalOf(now);
        long oldest = newest - BUCKETS + 1;

        Tally total = new Tally();
        List<TrafficSample> series = new ArrayList<>(BUCKETS);
        for (long interval = oldest; interval <= newest; interval++) {
            Tally tally = bucketOf(interval).tally();
            total.add(tally);
            series.add(new TrafficSample(startOf(interval), tally.requests(), tally.serverErrors));
        }
        return new TrafficMetrics(
                (long) BUCKETS * BUCKET_SECONDS,
                total.requests(),
                total.requests() / secondsObserved(startOf(oldest), now),
                total.latencies(),
                total.clientErrors,
                total.serverErrors,
                total.injectedFaults,
                total.requests() == 0 ? 0 : (double) total.serverErrors / total.requests(),
                series);
    }

    /** The first second counts as a whole one. Otherwise a single early request would look like heavy traffic. */
    private double secondsObserved(Instant windowStart, Instant now) {
        Instant since = observingSince.isAfter(windowStart) ? observingSince : windowStart;
        return Math.max(1, Duration.between(since, now).toMillis() / 1000.0);
    }

    /** A slot is reused after five minutes. What it still holds from the interval before has expired. */
    private Bucket bucketOf(long interval) {
        Bucket bucket = buckets[slotOf(interval)];
        return bucket != null && bucket.interval() == interval ? bucket : new Bucket(interval, new Tally());
    }

    private static int slotOf(long interval) {
        return Math.floorMod(interval, BUCKETS);
    }

    private static long intervalOf(Instant time) {
        return Math.floorDiv(time.getEpochSecond(), BUCKET_SECONDS);
    }

    private static Instant startOf(long interval) {
        return Instant.ofEpochSecond(interval * BUCKET_SECONDS);
    }

    /** @param interval number of the five seconds since the epoch that the bucket covers */
    private record Bucket(long interval, Tally tally) {}

    private static final class Tally {

        private final Histogram latencyMicros = new Histogram(SIGNIFICANT_DIGITS);
        private long clientErrors;
        private long serverErrors;
        private long injectedFaults;

        void add(Duration latency, RequestResult result) {
            latencyMicros.recordValue(latency.toNanos() / 1000);
            switch (result) {
                case SUCCESS -> {}
                case CLIENT_ERROR -> clientErrors++;
                case SERVER_ERROR -> serverErrors++;
                case INJECTED_FAULT -> injectedFaults++;
            }
        }

        void add(Tally other) {
            latencyMicros.add(other.latencyMicros);
            clientErrors += other.clientErrors;
            serverErrors += other.serverErrors;
            injectedFaults += other.injectedFaults;
        }

        long requests() {
            return latencyMicros.getTotalCount();
        }

        LatencyMetrics latencies() {
            return requests() == 0
                    ? new LatencyMetrics(null, null, null, null)
                    : new LatencyMetrics(percentile(50), percentile(95), percentile(99), percentile(100));
        }

        private double percentile(double percentile) {
            return latencyMicros.getValueAtPercentile(percentile) / 1000.0;
        }
    }
}
