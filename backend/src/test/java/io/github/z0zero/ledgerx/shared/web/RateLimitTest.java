package io.github.z0zero.ledgerx.shared.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class RateLimitTest {

    private final RateLimit limit = new RateLimit(2, Duration.ofMinutes(1));
    private Instant now = Instant.parse("2026-01-01T12:00:00Z");

    @Test
    void refusesWhatExceedsTheLimitAndTellsHowLongToWait() {
        limit.acquire(now, "Too many.");
        setTime("12:00:40");
        limit.acquire(now, "Too many.");

        ApiException refused = catchThrowableOfType(ApiException.class, () -> limit.acquire(now, "Too many."));

        assertThat(refused).hasMessage("Too many.");
        assertThat(refused.code()).isEqualTo(ErrorCode.RATE_LIMITED);
        assertThat(refused.retryAfter()).isEqualTo(Duration.ofSeconds(20));
    }

    @Test
    void everyEventCountsForExactlyOnePeriod() {
        limit.acquire(now, "Too many.");
        setTime("12:00:40");
        limit.acquire(now, "Too many.");

        setTime("12:00:59.999");
        assertRefused();
        setTime("12:01:00");
        assertAllowed();
        assertRefused();
        setTime("12:01:40");
        assertAllowed();
    }

    /** The header knows only whole seconds. Rounding down would send the client back too early. */
    @Test
    void roundsTheWaitUp() {
        limit.acquire(now, "Too many.");
        limit.acquire(now, "Too many.");
        setTime("12:00:59.999");

        assertThat(catchThrowableOfType(ApiException.class, () -> limit.acquire(now, "Too many."))
                        .retryAfter())
                .isEqualTo(Duration.ofSeconds(1));
    }

    @Test
    void aReleasedEventDoesNotCount() {
        limit.acquire(now, "Too many.");
        limit.acquire(now, "Too many.");

        limit.release(now);

        assertAllowed();
        assertRefused();
    }

    private void assertAllowed() {
        assertThatCode(() -> limit.acquire(now, "Too many.")).doesNotThrowAnyException();
    }

    private void assertRefused() {
        assertThat(catchThrowableOfType(ApiException.class, () -> limit.acquire(now, "Too many.")))
                .isNotNull();
    }

    private void setTime(String time) {
        now = Instant.parse("2026-01-01T" + time + "Z");
    }
}
