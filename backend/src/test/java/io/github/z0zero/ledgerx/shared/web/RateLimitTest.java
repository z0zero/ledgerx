package io.github.z0zero.ledgerx.shared.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class RateLimitTest {

    private final Clock clock = mock();
    private final RateLimit limit = new RateLimit(2, Duration.ofMinutes(1), clock);

    @BeforeEach
    void start() {
        setTime("12:00:00");
    }

    @Test
    void refusesWhatExceedsTheLimitAndTellsHowLongToWait() {
        limit.acquire("Too many.");
        setTime("12:00:40");
        limit.acquire("Too many.");

        ApiException refused = catchThrowableOfType(ApiException.class, () -> limit.acquire("Too many."));

        assertThat(refused).hasMessage("Too many.");
        assertThat(refused.code()).isEqualTo(ErrorCode.RATE_LIMITED);
        assertThat(refused.retryAfter()).isEqualTo(Duration.ofSeconds(20));
    }

    @Test
    void everyEventCountsForExactlyOnePeriod() {
        limit.acquire("Too many.");
        setTime("12:00:40");
        limit.acquire("Too many.");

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
        limit.acquire("Too many.");
        limit.acquire("Too many.");
        setTime("12:00:59.999");

        assertThat(catchThrowableOfType(ApiException.class, () -> limit.acquire("Too many."))
                        .retryAfter())
                .isEqualTo(Duration.ofSeconds(1));
    }

    @Test
    void aReleasedEventDoesNotCount() {
        limit.acquire("Too many.");
        Instant event = limit.acquire("Too many.");

        limit.release(event);

        assertAllowed();
        assertRefused();
    }

    private void assertAllowed() {
        assertThatCode(() -> limit.acquire("Too many.")).doesNotThrowAnyException();
    }

    private void assertRefused() {
        assertThat(catchThrowableOfType(ApiException.class, () -> limit.acquire("Too many.")))
                .isNotNull();
    }

    private void setTime(String time) {
        when(clock.instant()).thenReturn(Instant.parse("2026-01-01T" + time + "Z"));
    }
}
