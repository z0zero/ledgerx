package io.github.z0zero.ledgerx.system;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.assertj.core.api.Assertions.withinPercentage;

import io.github.z0zero.ledgerx.system.SystemMetrics.LatencyMetrics;
import io.github.z0zero.ledgerx.system.SystemMetrics.TrafficMetrics;
import io.github.z0zero.ledgerx.system.SystemMetrics.TrafficSample;
import io.github.z0zero.ledgerx.testsupport.Concurrently;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class TrafficWindowTest {

    private static final Instant START = Instant.parse("2026-01-01T12:00:00Z");

    private final ManualClock clock = new ManualClock(START);
    private final TrafficWindow window = new TrafficWindow(clock);

    @Test
    void withoutRequestsThereAreNoLatencies() {
        TrafficMetrics traffic = window.read();

        assertThat(traffic.windowSeconds()).isEqualTo(300);
        assertThat(traffic.requests()).isZero();
        assertThat(traffic.requestsPerSecond()).isZero();
        assertThat(traffic.serverErrorRate()).isZero();
        assertThat(traffic.latencyMs()).isEqualTo(new LatencyMetrics(null, null, null, null));
    }

    @Test
    void theSeriesCoversFiveMinutesInStepsOfFiveSeconds() {
        clock.advance(Duration.ofSeconds(3));

        List<TrafficSample> series = window.read().series();

        assertThat(series)
                .containsExactlyElementsOf(IntStream.rangeClosed(-59, 0)
                        .mapToObj(step -> new TrafficSample(START.plusSeconds(step * 5L), 0, 0))
                        .toList());
    }

    @Test
    void sortsRequestsIntoTheirFiveSeconds() {
        record(2, RequestResult.SUCCESS);
        clock.advance(Duration.ofMillis(4_999));
        record(1, RequestResult.SERVER_ERROR);
        clock.advance(Duration.ofMillis(1));
        record(4, RequestResult.SUCCESS);

        List<TrafficSample> series = window.read().series();

        assertThat(series.subList(58, 60))
                .containsExactly(new TrafficSample(START, 3, 1), new TrafficSample(START.plusSeconds(5), 4, 0));
        assertThat(series.subList(0, 58)).allMatch(sample -> sample.requests() == 0);
    }

    @Test
    void forgetsRequestsAfterFiveMinutes() {
        record(3, RequestResult.CLIENT_ERROR);
        clock.advance(Duration.ofMillis(299_999));

        assertThat(window.read().requests()).isEqualTo(3);
        assertThat(window.read().series().getFirst()).isEqualTo(new TrafficSample(START, 3, 0));

        clock.advance(Duration.ofMillis(1));

        TrafficMetrics expired = window.read();
        assertThat(expired.requests()).isZero();
        assertThat(expired.clientErrors()).isZero();
        assertThat(expired.latencyMs().max()).isNull();
        assertThat(expired.series()).allMatch(sample -> sample.requests() == 0);
    }

    @Test
    void doesNotMixAReusedBucketWithWhatItHeldBefore() {
        window.record(Duration.ofSeconds(9), RequestResult.SERVER_ERROR);
        clock.advance(Duration.ofMinutes(5));
        window.record(Duration.ofMillis(9), RequestResult.SUCCESS);

        TrafficMetrics traffic = window.read();

        assertThat(traffic.requests()).isEqualTo(1);
        assertThat(traffic.serverErrors()).isZero();
        assertThat(traffic.latencyMs().max()).isCloseTo(9, withinPercentage(1));
    }

    @Test
    void mergesTheLatenciesOfAllBuckets() {
        IntStream.rangeClosed(1, 1_000).forEach(milliseconds -> {
            window.record(Duration.ofMillis(milliseconds), RequestResult.SUCCESS);
            clock.advance(Duration.ofMillis(250));
        });

        LatencyMetrics latency = window.read().latencyMs();

        assertThat(latency.p50()).isCloseTo(500, withinPercentage(1));
        assertThat(latency.p95()).isCloseTo(950, withinPercentage(1));
        assertThat(latency.p99()).isCloseTo(990, withinPercentage(1));
        assertThat(latency.max()).isCloseTo(1_000, withinPercentage(1));
    }

    @Test
    void measuresFastAndSlowRequestsEquallyWell() {
        window.record(Duration.ofNanos(420_000), RequestResult.SUCCESS);
        assertThat(window.read().latencyMs().max()).isCloseTo(0.42, withinPercentage(1));

        window.record(Duration.ofMinutes(2), RequestResult.SUCCESS);
        LatencyMetrics latency = window.read().latencyMs();
        assertThat(latency.p50()).isCloseTo(0.42, withinPercentage(1));
        assertThat(latency.max()).isCloseTo(120_000, withinPercentage(1));
    }

    @Test
    void onlyRealServerErrorsRaiseTheErrorRate() {
        record(5, RequestResult.SUCCESS);
        record(2, RequestResult.CLIENT_ERROR);
        record(1, RequestResult.SERVER_ERROR);
        record(2, RequestResult.INJECTED_FAULT);

        TrafficMetrics traffic = window.read();

        assertThat(traffic.requests()).isEqualTo(10);
        assertThat(traffic.clientErrors()).isEqualTo(2);
        assertThat(traffic.serverErrors()).isEqualTo(1);
        assertThat(traffic.injectedFaults()).isEqualTo(2);
        assertThat(traffic.serverErrorRate()).isEqualTo(0.1);
        assertThat(traffic.series().getLast()).isEqualTo(new TrafficSample(START, 10, 1));
    }

    @Test
    void theRateOfAYoungApplicationCoversOnlyTheTimeSinceItsStart() {
        clock.advance(Duration.ofSeconds(8));
        window.startObserving();
        record(30, RequestResult.SUCCESS);
        clock.advance(Duration.ofSeconds(20));

        assertThat(window.observingSince()).isEqualTo(START.plusSeconds(8));
        assertThat(window.read().requestsPerSecond()).isEqualTo(1.5);
    }

    @Test
    void oneRequestAtTheStartIsNotHeavyTraffic() {
        clock.advance(Duration.ofMillis(10));
        record(1, RequestResult.SUCCESS);

        assertThat(window.read().requestsPerSecond()).isEqualTo(1);
    }

    @Test
    void theRateOfAnOlderApplicationCoversTheWindow() {
        clock.advance(Duration.ofHours(1));
        record(600, RequestResult.SUCCESS);

        // The current bucket has just begun, so the window reaches back 59 complete buckets.
        assertThat(window.read().requestsPerSecond()).isCloseTo(600 / 295.0, within(0.001));
    }

    @Test
    void recoversWhenTheClockIsSetBack() {
        record(5, RequestResult.SUCCESS);
        clock.advance(Duration.ofHours(-1));
        record(2, RequestResult.SUCCESS);

        TrafficMetrics traffic = window.read();

        assertThat(traffic.requests()).isEqualTo(2);
        assertThat(traffic.requestsPerSecond()).isEqualTo(2);
    }

    /** Readers and writers compete while the clock moves on, but no request is old enough to expire. */
    @Test
    void losesNothingUnderConcurrentRequests() {
        int writers = 8;
        int requestsPerWriter = 5_000;

        Concurrently.run(writers + 1, index -> {
            for (int request = 0; request < requestsPerWriter; request++) {
                if (index == writers) {
                    assertAgreement(window.read());
                } else {
                    window.record(Duration.ofMillis(request), RequestResult.values()[request % 4]);
                    clock.advance(Duration.ofMillis(5));
                }
            }
            return null;
        });

        TrafficMetrics traffic = window.read();
        assertAgreement(traffic);
        assertThat(traffic.requests()).isEqualTo(40_000);
        assertThat(traffic.clientErrors()).isEqualTo(10_000);
        assertThat(traffic.serverErrors()).isEqualTo(10_000);
        assertThat(traffic.injectedFaults()).isEqualTo(10_000);
    }

    private static void assertAgreement(TrafficMetrics traffic) {
        assertThat(traffic.series().stream().mapToLong(TrafficSample::requests).sum())
                .isEqualTo(traffic.requests());
        assertThat(traffic.series().stream()
                        .mapToLong(TrafficSample::serverErrors)
                        .sum())
                .isEqualTo(traffic.serverErrors());
    }

    private void record(int times, RequestResult result) {
        for (int request = 0; request < times; request++) {
            window.record(Duration.ofMillis(10), result);
        }
    }

    private static final class ManualClock extends Clock {

        private final AtomicReference<Instant> now;

        ManualClock(Instant start) {
            now = new AtomicReference<>(start);
        }

        void advance(Duration step) {
            now.updateAndGet(instant -> instant.plus(step));
        }

        @Override
        public Instant instant() {
            return now.get();
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            throw new UnsupportedOperationException();
        }
    }
}
